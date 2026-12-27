// Slice 32 probe: one committed row each second, in WAL mode, as the store of the Durable host writes.
// At its start it prints the integrity check and the row count of the store that it finds, so a studio stop
// that broke the store shows in the log. Usage: node sqlite_writer.mjs <store file>
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(process.argv[2]);
db.exec("PRAGMA journal_mode = WAL");
db.exec("CREATE TABLE IF NOT EXISTS beats (at TEXT NOT NULL)");
const [check] = db.prepare("PRAGMA integrity_check").all();
const { rows, newest } = db.prepare("SELECT COUNT(*) AS rows, MAX(at) AS newest FROM beats").get();
console.log(`${new Date().toISOString()} start: integrity=${check.integrity_check} rows=${rows} newest=${newest}`);
const insert = db.prepare("INSERT INTO beats (at) VALUES (?)");
setInterval(() => insert.run(new Date().toISOString()), 1000);
