// Rebuild the committed fixture store. Run with: node make_waiting_work_fixture.ts <storeFile>
import { rmSync } from "node:fs";
import { buildWaitingWorkStore } from "./waiting_work_store.ts";

const storeFile = process.argv[2];
if (storeFile === undefined) {
	console.error("usage: make_waiting_work_fixture.ts <storeFile>");
	process.exit(64);
}
for (const suffix of ["", "-wal", "-shm"]) rmSync(`${storeFile}${suffix}`, { force: true });
await buildWaitingWorkStore(storeFile);
process.exit(0);
