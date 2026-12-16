import { posix } from "node:path";
import { describe, expect, it } from "vitest";
import { loadTeamLeadAgentDir } from "../test_support/team_lead_sandbox_modules.ts";

// Slice 26: the folder of the agent copy of one team lead. Pure: it reads no disk.

const SESSION_DIR = "/teamspace/studios/this_studio/priority-dev-vision/jobs/team-lead-1/session";
const FILE = `${SESSION_DIR}/team-lead-1.jsonl`;

describe("teamLeadAgentDir", () => {
	it("is a folder directly inside the folder of the session file, and not the session file", async () => {
		const agentDir = (await loadTeamLeadAgentDir())(FILE);
		expect(posix.dirname(agentDir)).toBe(SESSION_DIR);
		expect(agentDir).not.toBe(FILE);
		expect(agentDir.endsWith(".jsonl")).toBe(false);
	});

	it("is the same folder for the same session file, so a restart finds the copy", async () => {
		const teamLeadAgentDir = await loadTeamLeadAgentDir();
		expect(teamLeadAgentDir(FILE)).toBe(teamLeadAgentDir(FILE));
	});

	it("differs for two session files in one folder", async () => {
		const teamLeadAgentDir = await loadTeamLeadAgentDir();
		expect(teamLeadAgentDir(`${SESSION_DIR}/team-lead-2.jsonl`)).not.toBe(teamLeadAgentDir(FILE));
	});
});
