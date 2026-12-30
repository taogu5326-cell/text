import { randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

export function accounts(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS accounts (name TEXT PRIMARY KEY, salt BLOB NOT NULL, digest BLOB NOT NULL)",
  );
  const find = db.prepare("SELECT salt,digest FROM accounts WHERE name=?");
  return {
    list: () =>
      db
        .prepare("SELECT name FROM accounts ORDER BY name")
        .all()
        .map((row) => row.name),
    create(name, password) {
      if (
        !name ||
        name.length > 64 ||
        name !== name.trim().replace(/\s+/g, " ") ||
        password.length < 12 ||
        password.length > 256
      )
        throw Error(
          "Provide a unique name (1–64 characters) and a password (12–256 characters).",
        );
      const salt = randomBytes(16);
      db.prepare("INSERT INTO accounts VALUES (?,?,?)").run(
        name,
        salt,
        scryptSync(password, salt, 64),
      );
    },
    async verify(name, password) {
      if (
        typeof name !== "string" ||
        typeof password !== "string" ||
        password.length > 256
      )
        return false;
      const row = find.get(name);
      const digest = await promisify(scrypt)(
        password,
        row?.salt ?? randomBytes(16),
        64,
      );
      return !!row && timingSafeEqual(digest, row.digest);
    },
  };
}
if (import.meta.main) {
  const db = new DatabaseSync(process.env.DB || "board.sqlite");
  accounts(db).create(
    process.argv[2],
    readFileSync(0, "utf8").replace(/\r?\n$/, ""),
  );
  console.log("Account created");
}
