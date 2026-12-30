import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { accounts } from "./accounts.mjs";

const dir = mkdtempSync(tmpdir() + "/orbit-api-");
const env = { ...process.env, DB: dir + "/test.sqlite", PORT: "0" };
const db = new DatabaseSync(env.DB);
const name = "Alex Chen",
  password = crypto.randomUUID();
accounts(db).create(name, password);
db.close();
const body = {
  id: crypto.randomUUID(),
  version: 1,
  kind: 2,
  title: "Halo",
  category: "Lighting",
  files: [],
};
try {
  for (let i = 0; i < 2; i++) {
    const child = spawn(process.execPath, ["server.mjs"], { env });
    try {
      const origin = String((await once(child.stdout, "data"))[0]).trim();
      const headers = {
        origin,
        "content-type": "application/json",
        "x-member": encodeURIComponent(name),
      };
      const post = (path, data) =>
        fetch(origin + path, {
          method: "POST",
          headers,
          body: JSON.stringify(data),
        });
      const read = () => fetch(origin + "/records", { headers });
      assert.equal((await read()).status, 401);
      assert.equal((await post("/records", body)).status, 401);
      assert.equal(
        (await post("/login", { name, password: "invalid" })).status,
        401,
      );
      const auth = await post("/login", { name, password });
      assert.equal(auth.status, 200);
      headers.cookie = auth.headers.get("set-cookie").split(";")[0];
      if (!i) {
        assert.equal((await post("/records", body)).status, 200);
        assert.equal((await post("/records", body)).status, 409);
        headers["x-member"] = "Someone";
        assert.equal(
          (await post("/records", { ...body, version: 2 })).status,
          401,
        );
      } else
        assert.deepEqual(await (await read()).json(), {
          member: name,
          members: [name],
          records: [body],
        });
      assert.equal((await post("/logout", {})).status, 200);
      assert.equal((await read()).status, 401);
    } finally {
      child.kill();
      await once(child, "exit");
    }
  }
} finally {
  rmSync(dir, { recursive: true });
}
console.log("Account, session, restart and conflict checks passed");
