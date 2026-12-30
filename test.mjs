import { chromium } from "playwright";
import binary from "@sparticuz/chromium";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
const dir = mkdtempSync(tmpdir() + "/orbit-ui-");
const DB = dir + "/test.sqlite";
const passwords = new Map();
for (const name of ["Alex Chen", "Maya Patel", "Sam Kim"]) {
  const input = crypto.randomUUID();
  passwords.set(name, input);
  execFileSync(process.execPath, ["accounts.mjs", name], {
    input,
    env: { ...process.env, DB },
  });
}
const server = spawn(process.execPath, ["server.mjs"], {
  env: { ...process.env, PORT: "0", DB },
});
let browser;
try {
  const [address] = await once(server.stdout, "data");
  browser = await chromium.launch({
    executablePath: await binary.executablePath(),
    args: ["--disable-gpu"],
  });
  mkdirSync("shots", { recursive: true });
  const url = String(address).trim();
  {
    console.log(url);
    const p = await browser.newPage({
      viewport: { width: 1440, height: 980 },
      timezoneId: "Asia/Shanghai",
    });
    p.on("pageerror", console.error);
    p.setDefaultTimeout(3500);
    await p.clock.setFixedTime(new Date("2026-12-29T00:30:00+08:00"));
    await p.goto(url);
    const l = (s) => p.locator(s),
      nav = (i) => l("nav button").nth(i).click(),
      field = (n) => l('[name="' + n + '"]'),
      fill = (n, v) => field(n).fill(v),
      select = (n, v) => field(n).selectOption({ label: v });
    const record = (t) => l("section button").filter({ hasText: t });
    const shot = async (n) => {
      if (url.startsWith("http"))
        await p.screenshot({ path: "shots/" + n + ".png", fullPage: true });
    };
    async function save() {
      await l("form .primary").click();
      await l("dialog").waitFor({ state: "hidden" });
    }
    async function task(
      title,
      stage,
      due = "2026-12-29",
      owner = "Alex Chen",
      done = false,
    ) {
      await l("#add").click();
      await fill("title", title);
      await select("owner", owner);
      await select("stage", stage);
      await fill("due", due);
      if (done) await field("done").check();
      await save();
      await record(title).waitFor();
    }
    async function login(name) {
      await fill("name", name);
      await fill("password", passwords.get(name));
      await l("form button").click();
      await p.getByText(name, { exact: true }).first().waitFor();
      assert.equal(await l("#member").textContent(), name);
    }
    await shot("login");
    await login("Alex Chen");
    await nav(1);
    await task("Halo desk lamp", "Initiation", "2026-12-27");
    await task("Wave speaker", "Design", "2026-12-30");
    await task("Air charging dock", "Testing", "2026-12-29", "Maya Patel");
    await task("Clip travel light", "Launch", "2026-12-29", "Alex Chen", true);
    await task("Slate mini", "Initiation");
    await record("Halo").click();
    await select("stage", "Sampling");
    await fill("details", "Check the frosted diffuser");
    await save();
    await p.reload();
    await nav(1);
    await l(".column")
      .filter({ hasText: "Sampling" })
      .getByText("Halo desk lamp", { exact: false })
      .waitFor();
    await shot("development");
    await l("[type=search]").fill("diffuser");
    assert.equal(await l(".card").count(), 1);
    await record("Halo").click();
    assert.equal(
      await field("details").inputValue(),
      "Check the frosted diffuser",
    );
    await l("#cancel").click();
    await nav(4);
    await task("Reduce hinge noise", "Feedback");
    await task("Cable strain relief", "Planning", "2026-12-28");
    await task("Battery status LED", "Feedback", "2026-12-30");
    await task("Improve grip", "Results", "2026-12-31", "Sam Kim");
    await record("hinge").click();
    await select("stage", "Execution");
    const fields = {
      details: "Clicking on rotation",
      plan: "Fit a nylon washer",
      progress: "Trial batch assembled",
      result: "Noise reduced by 6 dB",
    };
    for (const [key, v] of Object.entries(fields)) await fill(key, v);
    await save();
    await p.reload();
    await nav(4);
    await l(".column")
      .filter({ hasText: "Execution" })
      .getByText("Reduce hinge noise", { exact: false })
      .waitFor();
    await shot("improvements");
    await l("[type=search]").fill("nylon");
    assert.equal(await l(".card").count(), 1);
    await record("hinge").click();
    for (const [key, v] of Object.entries(fields))
      assert.equal(await field(key).inputValue(), v);
    await shot("result");
    await l("#cancel").click();
    await nav(0);
    async function checkDay(names) {
      await l("#total")
        .getByText(names.length + " record", { exact: false })
        .waitFor();
      assert.deepEqual(
        (await l(".link span").allTextContents()).sort(),
        names.sort(),
      );
    }
    await checkDay([
      "Reduce hinge noise",
      "Halo desk lamp",
      "Cable strain relief",
      "Slate mini",
    ]);
    assert.equal(await l(".late").count(), 2);
    await shot("today");
    await record("hinge").click();
    assert.equal(await field("plan").inputValue(), fields.plan);
    await field("done").check();
    await save();
    await l(".row")
      .filter({ hasText: "Halo" })
      .locator("[data-complete]")
      .click();
    await checkDay(["Cable strain relief", "Slate mini"]);
    await l("#logout").click();
    await login("Maya Patel");
    await checkDay(["Air charging dock"]);
    await shot("member");
    await record("Air charging dock").click();
    assert.equal(await field("owner").inputValue(), "Maya Patel");
    await shot("original");
    await l("#cancel").click();
    await p.clock.setFixedTime(new Date("2026-12-30T00:30:00+08:00"));
    await p.reload();
    await checkDay(["Air charging dock"]);
    assert.equal(await l(".late").count(), 1);
    await l("[data-complete]").click();
    await checkDay([]);
    await shot("completed");
    await l("#logout").click();
    await login("Alex Chen");
    await checkDay([
      "Wave speaker",
      "Battery status LED",
      "Cable strain relief",
      "Slate mini",
    ]);
    await shot("tomorrow");
    const png = await p.evaluate(() => {
      const canvas = document.createElement("canvas"),
        c = canvas.getContext("2d");
      c.fillStyle = "#edf4f6";
      c.fillRect(0, 0, 300, 150);
      c.strokeStyle = "#14596b";
      c.lineWidth = 8;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(115, 128);
      c.lineTo(185, 128);
      c.moveTo(150, 125);
      c.lineTo(110, 64);
      c.lineTo(166, 22);
      c.stroke();
      c.fillStyle = "#158773";
      c.beginPath();
      c.arc(175, 52, 31, Math.PI, 2 * Math.PI);
      c.fill();
      return canvas.toDataURL().split(",")[1];
    });
    for (const [i, title, category, type] of [
      [2, "Halo desk lamp", "Lighting"],
      [3, "Diffuser assembly", "Assembly", "Document"],
      [3, "How do I reset Halo?", "Support", "FAQ"],
    ]) {
      await nav(i);
      await l("#add").click();
      await fill("title", title);
      await fill("category", category);
      if (type) await select("type", type);
      await fill(
        "details",
        type === "FAQ"
          ? "Hold the power button for five seconds."
          : type
            ? "Align the tabs before fitting the diffuser."
            : "Adjustable LED reading lamp",
      );
      await l("[type=file]").setInputFiles([
        {
          name: "halo.png",
          mimeType: "image/png",
          buffer: Buffer.from(png, "base64"),
        },
        {
          name: "guide.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("Halo manual"),
        },
      ]);
      await save();
      await record(title).click();
      const key = i === 2 ? "specs" : "details";
      const value = (await field(key).inputValue()) + " Halo model H12";
      await fill(key, value);
      await save();
      await p.reload();
      await nav(i);
      await record(title).waitFor();
      await l("#filter").selectOption(category);
      await l("[type=search]").fill("h12");
      assert.equal(await l(".card").count(), 1);
      await shot(type || "product");
      await record(title).click();
      assert.equal(await field(key).inputValue(), value);
      await shot((type || "product") + "-files");
      for (const file of ["halo.png", "guide.txt"]) {
        const [tab] = await Promise.all([
          p.context().waitForEvent("page"),
          p.getByText(file, { exact: true }).click(),
        ]);
        await tab.waitForLoadState();
        if (file.endsWith("png"))
          assert.equal(
            await tab.locator("img").evaluate((img) => img.naturalWidth),
            300,
          );
        else assert.equal(await tab.locator("body").innerText(), "Halo manual");
        await tab.close();
      }
      await l("#cancel").click();
    }
    await nav(3);
    await shot("knowledge");
    await nav(0);
    await l("#add").click();
    await select("source", "Improvements");
    await fill("title", "Check fastener");
    await fill("plan", "Measure torque");
    await save();
    await record("Check fastener").click();
    assert.equal(await field("plan").inputValue(), "Measure torque");
    await fill("title", "Check fastener torque");
    await save();
    await p.reload();
    await record("Check fastener torque").waitFor();
    await nav(4);
    await record("Check fastener torque").waitFor();
    await p.close();
    console.log("PASS");
  }
} finally {
  await browser?.close();
  server.kill();
  await once(server, "exit");
  rmSync(dir, { recursive: true });
}
