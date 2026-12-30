import { beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";

// Openrig slice 9: the route names the job folder of a team lead, from the jobs root and the team lead id. The inspector binds that folder, so no file
// that a team lead writes may name it. The machine's `open` is a fake: no program starts.

const JOBS = "/teamspace/studios/this_studio/priority-dev-vision/jobs";
const workOf = (childId: string) => `${JOBS}/${childId}/work`;

beforeEach(() => resetOpened());

/** One host run: a route on a fake machine whose session files all name `/home/lightning` as their folder, as a team lead could write. */
async function makeRoute() {
	const create = await loadCreateRpcTeamLeadRoute();
	const header = `${JSON.stringify({ type: "session", id: "sess-1", cwd: "/home/lightning" })}\n`;
	const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => (sessionReadOf(argv) !== undefined || argv[0] === "head" ? { exitCode: 0, stdout: header, stderr: "" } : undefined),
		makeFolder: async () => {},
	});
	return create({ machine, sessionDir: "/tmp/priority-dev", jobsRoot: JOBS } as unknown as Parameters<typeof create>[0]);
}

describe("the work folder that the route names", () => {
	it("is the folder that each new team lead runs in, its own under the jobs root, also after a restart", async () => {
		const route = await makeRoute();
		const first = await route.start("Make the reader tests pass.");
		const second = await route.start("Write the deploy notes.");
		expect([route.workFolder?.(first.childId), route.workFolder?.(second.childId)]).toEqual([workOf(first.childId), workOf(second.childId)]);
		expect(opened.calls.map((call) => call.options.cwd)).toEqual([workOf(first.childId), workOf(second.childId)]);
		await route.restart(first.childId);
		expect(route.workFolder?.(first.childId)).toBe(workOf(first.childId));
	});

	it("is the job folder of an adopted team lead after a host restart, whatever its record and session file name", async () => {
		const before = await makeRoute();
		const { childId } = await before.start("Make the reader tests pass.");

		const after = await makeRoute();
		await after.adopt?.({ childId, task: "Make the reader tests pass.", sessionFile: "/home/lightning/elsewhere/session.jsonl", secrets: [], writable: ["/home/lightning"], startedAt: 1 });
		expect(after.workFolder?.(childId)).toBe(workOf(childId));
	});

	it("is none for a team lead that the route does not know, such as an id that climbs out of the jobs root", async () => {
		const route = await makeRoute();
		const { childId } = await route.start("Make the reader tests pass.");
		expect(route.workFolder?.(childId)).toBe(workOf(childId));
		expect(route.workFolder?.("team-lead-99")).toBeUndefined();
		expect(route.workFolder?.("../..")).toBeUndefined();
	});
});
