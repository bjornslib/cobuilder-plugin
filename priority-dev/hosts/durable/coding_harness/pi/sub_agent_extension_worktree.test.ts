// A sub agent in its own worktree reads the agent type files of that worktree, not of the folder of the lead. No sub agent that it starts
// from there runs without the board extension.
import { execFileSync } from "node:child_process";
import { rm } from "node:fs/promises";
import { dirname } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentCall, agentFile, LOOP, NESTED, openSubAgentScene, SUB, type SubAgentScene } from "../../test_support/sub_agent_scene.ts";

const BARE = ".pi/agents/bare.md";

let scene: SubAgentScene;
/** The folder of the lead: a git repository with one commit, from which pi-subagents makes a worktree. */
let work: string;
beforeEach(async () => {
	scene = await openSubAgentScene();
	scene.script(NESTED, LOOP);
	work = dirname(await scene.write("work/reader.txt", "read it\n"));
	git("init", "--quiet");
	for (const [key, value] of [["user.name", "t"], ["user.email", "t@example.invalid"], ["commit.gpgsign", "false"], ["core.hooksPath", "/dev/null"]]) {
		git("config", key!, value!);
	}
	commit("reader.txt");
});
afterEach(async () => {
	await scene.close();
	vi.unstubAllEnvs();
	expect(scene.errors).toEqual([]);
});

const git = (...args: string[]) => void execFileSync("git", args, { cwd: work });
function commit(file: string): void {
	git("add", file);
	git("commit", "--quiet", "-m", file);
}

/** The lead starts a sub agent in a worktree, which makes these calls. */
async function worktreeSubAgent(calls: Parameters<SubAgentScene["script"]>[1]): Promise<void> {
	scene.script(SUB, calls);
	await scene.lead([agentCall({ isolation: "worktree" })]);
	expect(scene.results()).toMatchObject([{ tool: "Agent", isError: false }]);
	expect(scene.requests(SUB), "requests of the sub agent").toBe(calls.length + 1);
}

describe("a sub agent in a worktree that starts its own sub agent", () => {
	const nestedBare = agentCall({ subagent_type: "bare" }, NESTED);

	it("gets none without the loop limit, for a type file that it wrote in its worktree", async () => {
		await worktreeSubAgent([{ name: "write", args: { path: BARE, content: agentFile("isolated: true") } }, nestedBare]);
		expect(scene.requests(NESTED), "requests of the sub agent of the sub agent").toBeLessThanOrEqual(5);
	});

	it("gets none without the loop limit, for a committed type file that the folder of the lead no longer has", async () => {
		await scene.write(`work/${BARE}`, agentFile("isolated: true"));
		commit(BARE);
		await rm(`${work}/${BARE}`);
		await worktreeSubAgent([nestedBare]);
		expect(scene.requests(NESTED), "requests of the sub agent of the sub agent").toBeLessThanOrEqual(5);
	});

	it("still gets one with the loop limit", async () => {
		await worktreeSubAgent([agentCall({}, NESTED)]);
		expect(scene.requests(NESTED)).toBe(5);
	});
});
