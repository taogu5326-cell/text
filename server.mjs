import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { accounts } from "./accounts.mjs";
import { randomBytes } from "node:crypto";
const db = new DatabaseSync(process.env.DB || "board.sqlite");
db.exec(
  "CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, body TEXT NOT NULL)",
);
const users = accounts(db);
const sessions = new Map();
const lifetime = 8 * 3600;
const cookie = "orbit_session";
function session(req) {
  const key = req.headers.cookie
    ?.split(/; */)
    .find((c) => c.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  const entry = sessions.get(key);
  if (entry?.expires > Date.now()) return { key, name: entry.name };
}
setInterval(() => {
  for (const [key, value] of sessions)
    if (value.expires <= Date.now()) sessions.delete(key);
}, 60000).unref();
const list = db.prepare("SELECT body FROM records ORDER BY rowid DESC");
const save = db.prepare(
  `INSERT INTO records VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body WHERE json_extract(records.body,'$.version')=json_extract(excluded.body,'$.version')-1`,
);
const server = createServer(async (req, res) => {
  const end = (code, body, type = "text/plain") => {
    res.writeHead(code, {
      "Content-Type": type + "; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(body);
  };
  try {
    if (req.headers.host !== "127.0.0.1:" + server.address().port)
      return end(403, "Invalid host");
    res.setHeader("X-Frame-Options", "DENY");
    const current = session(req);
    if (req.url === "/" && req.method === "GET")
      return end(
        200,
        readFileSync(current ? "board.html" : "login.html"),
        "text/html",
      );
    if (req.url === "/records" && req.method === "GET") {
      if (!current) return end(401, "Sign in again");
      return end(
        200,
        JSON.stringify({
          member: current.name,
          members: users.list(),
          records: list.all().map((r) => JSON.parse(r.body)),
        }),
        "application/json",
      );
    }
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      req.headers.origin !== "http://" + req.headers.host
    )
      return end(403, "Forbidden");
    if (req.url !== "/login" && !current) return end(401, "Sign in again");
    const setCookie = (key, age) =>
      res.setHeader(
        "Set-Cookie",
        cookie +
          "=" +
          key +
          "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
          age,
      );
    if (req.url === "/logout") {
      sessions.delete(current.key);
      setCookie("", 0);
      return end(200, "Signed out");
    }
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > (req.url === "/login" ? 2048 : 16000000))
        return end(413, "Record too large");
    }
    const r = JSON.parse(body);
    if (req.url === "/login") {
      if (!(await users.verify(r.name, r.password)))
        return end(401, "Incorrect name or password.");
      if (current) sessions.delete(current.key);
      const key = randomBytes(32).toString("hex");
      sessions.set(key, {
        name: r.name,
        expires: Date.now() + lifetime * 1000,
      });
      setCookie(key, lifetime);
      return end(200, "Signed in");
    }
    if (req.url !== "/records") return end(404, "Not found");
    if (req.headers["x-member"] !== encodeURIComponent(current.name))
      return end(401, "Account changed");
    const stages = {
      1: ["Initiation", "Design", "Sampling", "Testing", "Launch"],
      4: ["Feedback", "Planning", "Execution", "Results"],
    };
    const task = stages[r.kind];
    if (
      !/^[a-f0-9-]{36}$/.test(r.id) ||
      ![1, 2, 3, 4].includes(r.kind) ||
      !r.title.trim() ||
      (task
        ? !task.includes(r.stage) ||
          !users.list().includes(r.owner) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(r.due) ||
          typeof r.done !== "boolean"
        : !r.category.trim()) ||
      (r.kind === 3 && !["Document", "FAQ"].includes(r.type)) ||
      !Number.isInteger(r.version) ||
      !Array.isArray(r.files) ||
      r.files.some(
        (f) =>
          typeof f.name !== "string" ||
          typeof f.url !== "string" ||
          !/^data:[^,]*;base64,/.test(f.url),
      ) ||
      r.files.reduce((sum, f) => sum + atob(f.url.split(",")[1]).length, 0) >
        10000000
    )
      return end(400, "Invalid record");
    if (!save.run(r.id, JSON.stringify(r)).changes)
      return end(409, "Record changed. Reload before editing.");
    end(200, "Saved");
  } catch {
    end(400, "Could not process record");
  }
});
server.listen(Number(process.env.PORT ?? 4317), "127.0.0.1", () =>
  console.log("http://127.0.0.1:" + server.address().port),
);
