// A live host that dies by SIGKILL inside one steer. Run with: node killable_once_host.ts <dir> <killAt> <stopped|running>
// Exit code 3: the turn ended with no kill.
import { writeSync } from "node:fs";
import { type KillAt, LEAD, startOnceHost } from "./once_host.ts";

const [dir, killAt, state] = process.argv.slice(2) as [string, KillAt, "stopped" | "running"];
const host = await startOnceHost(dir, { killAt, stopped: state === "stopped" });
await host.steer(LEAD);
writeSync(1, `NOT KILLED ${JSON.stringify(await host.results())}\n`);
process.exit(3);
