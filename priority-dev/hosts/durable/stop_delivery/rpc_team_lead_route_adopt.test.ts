import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeEnv, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import type { TeamLeadRoute } from "./team_lead_route.ts";

// Slice 13 of priority-dev-board: after a host restart, the route takes a team lead from its stored record. pi-env `openProcess` is a fake.
vi.mock("@earendil-works/pi-env", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@earendil-works/pi-env")>();
	const { fakeOpenProcess } = await import("../../../probes/remote_coding/test_support/fake_open_process.ts");
	return { ...actual, openProcess: fakeOpenProcess };
});

beforeEach(() => resetOpened());

const RECORD = { childId: "team-lead-old", task: "Fix the reader", sessionFile: "/tmp/priority-dev/sessions/team-lead-old.jsonl", secrets: [], writable: [], startedAt: 111 };
type Adopting = TeamLeadRoute & { adopt?(lead: typeof RECORD): Promise<void> };

async function adopted() {
	const create = await loadCreateRpcTeamLeadRoute();
	const { env } = fakeEnv("/work/box");
	const route = create({ env, sessionDir: "/tmp/priority-dev/sessions", leafId: async () => "leaf-1" }) as Adopting;
	expect(typeof route.adopt, "the route must take a stored record with `adopt`").toBe("function");
	await route.adopt!(RECORD);
	return route;
}

describe("a route that adopts a stored team lead", () => {
	it("starts no process, and refuses a steer while the lead does not run", async () => {
		const route = await adopted();
		expect(await route.steer(RECORD.childId, "continue")).toBe("refused");
		expect(opened.calls).toHaveLength(0);
	});

	it("starts it at restart on its session file, and sends no task", async () => {
		const route = await adopted();
		await route.restart(RECORD.childId);
		expect(opened.calls.map((call) => [call.options.cwd, call.options.argv])).toEqual([["/work/box", ["pi", "--mode", "rpc", "--session", RECORD.sessionFile]]]);
		expect(opened.calls[0]!.process.written).toEqual([]);
	});
});
