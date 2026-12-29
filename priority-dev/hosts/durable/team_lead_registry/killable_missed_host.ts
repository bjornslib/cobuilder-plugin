// A live host that dies by SIGKILL at one save point. Run with: node killable_missed_host.ts <dir> <storeFile> <mode> <arg>
//   stop <childId>   a host is up; the lead stops; the host dies just before commit number <PRIORITY_KILL_AT> from that stop
//   start -          the host dies just before commit number <PRIORITY_KILL_AT> of its start, which holds the catch-up
// Each commit of the store is a save point. Exit code 3: the work made fewer commits than that.
import { DatabaseSync } from "node:sqlite";
import { say, startMissedHost } from "./missed_scene.ts";

const [dir, storeFile, mode, childId] = process.argv.slice(2) as [string, string, "stop" | "start", string];
const killAt = Number(process.env.PRIORITY_KILL_AT);
let armed = false;
let commits = 0;
const exec = DatabaseSync.prototype.exec;
DatabaseSync.prototype.exec = function (this: DatabaseSync, sql: string) {
	if (armed && sql === "COMMIT" && ++commits === killAt) process.kill(process.pid, "SIGKILL");
	return exec.call(this, sql);
};

if (mode === "start") armed = true;
const scene = await startMissedHost(dir, { storeFile });
if (mode === "stop") {
	say(dir, childId, "assistant", "MARK-KILLED The reader is done.");
	armed = true;
	await scene.stop(childId);
}
await scene.settled(600);
process.exit(3);
