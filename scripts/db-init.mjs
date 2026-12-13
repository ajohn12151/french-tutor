// Create/upgrade the local database without starting the app.
//   npm run db:init
import { initDb } from "../lib/db.ts";
import { DatabaseSync } from "node:sqlite";

const dbPath = initDb();
const d = new DatabaseSync(dbPath);
const tables = d
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all()
  .map((r) => r.name);

console.log(`Database ready: ${dbPath}`);
console.log(`Tables (${tables.length}): ${tables.join(", ")}`);
