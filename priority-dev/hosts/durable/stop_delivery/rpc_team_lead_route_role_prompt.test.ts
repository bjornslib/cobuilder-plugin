import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { teamLeadAgentDir } from "../team_lead_sandbox/team_lead_sandbox.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { openLeadExtension, roleFileName } from "../test_support/team_lead_extension_scene.ts";

// Slice 26: the launch writes agents/team_lead.md beside the extension in the agent folder of the lead, following no link there.

const AUTHORED = join(import.meta.dirname, "../../..", "agents", "team_lead.md");
const LEADS = [
	{ lead: "a sandboxed lead", options: (f: SandboxFixture) => f.sandboxedLaunchOptions },
	{ lead: "a lead with no sandbox", options: (f: SandboxFixture) => f.launchOptions },
];

let f: SandboxFixture;
beforeEach(async () => {
	resetOpened();
	f = await openSandboxFixture();
});
afterEach(async () => {
	vi.unstubAllEnvs();
	await f.close();
});

async function authored(): Promise<string> {
	expect(existsSync(AUTHORED), "priority-dev/agents/team_lead.md exists").toBe(true);
	return readFile(AUTHORED, "utf8");
}

async function startLead(launch: object) {
	expect(roleFileName(), "the adapter returns a role prompt file").not.toBe("no-role-prompt-file");
	const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
	const route = createRpcTeamLeadRoute({ machine: fakeTeamLeadMachine(f.dir, {}, fakeOpenProcess), sessionDir: f.sessionDir, jobsRoot: join(f.dir, "jobs"), launch } as unknown as Parameters<typeof createRpcTeamLeadRoute>[0]);
	const { childId, sessionFile } = await route.start("Fix the reader");
	const agentDir = teamLeadAgentDir(sessionFile);
	const rolePath = join(agentDir, "extensions", roleFileName());
	const launchAt = (index: number) => f.launch([...opened.calls[index]!.options.argv], opened.calls[index]!.options.cwd);
	return { route, childId, agentDir, rolePath, launchAt };
}

const textOf = (path: string) => readFile(path, "utf8").catch(() => `no file ${path}`);

/** A file outside the agent folder, and a link to it where the role prompt goes. */
async function linkAt(rolePath: string): Promise<string> {
	const target = join(f.dir, "outside.md");
	await writeFile(target, "not the role prompt");
	await mkdir(dirname(rolePath), { recursive: true });
	await rm(rolePath, { force: true });
	await symlink(target, rolePath);
	return target;
}

describe.each(LEADS)("the launch of $lead", ({ options }) => {
	it("writes the authored role prompt beside the extension, at the start and after a restart", async () => {
		const prompt = await authored();
		const { route, childId, rolePath, launchAt } = await startLead(options(f));
		await launchAt(0);
		expect(await textOf(rolePath)).toBe(prompt);
		await writeFile(rolePath, "an older role");
		await route.restart(childId);
		await launchAt(1);
		expect(await textOf(rolePath)).toBe(prompt);
	});

	it("gives a lead whose extension adds the authored role prompt", async () => {
		const prompt = await authored();
		const { agentDir, launchAt } = await startLead(options(f));
		await launchAt(0);
		const lead = await openLeadExtension(agentDir, "rpc");
		try {
			const run = await lead.run();
			expect(run.rendered).toContain(prompt.trim());
			expect(lead.errors).toEqual([]);
		} finally {
			await lead.close();
		}
	});

	it("replaces a link at the role prompt and writes nothing through it, at the start and after a restart", async () => {
		const prompt = await authored();
		const { route, childId, rolePath, launchAt } = await startLead(options(f));
		const target = await linkAt(rolePath);
		await launchAt(0);
		expect(await textOf(target)).toBe("not the role prompt");
		expect((await lstat(rolePath)).isSymbolicLink()).toBe(false);
		expect(await textOf(rolePath)).toBe(prompt);
		await linkAt(rolePath);
		await route.restart(childId);
		await launchAt(1);
		expect(await textOf(target)).toBe("not the role prompt");
		expect((await lstat(rolePath)).isSymbolicLink()).toBe(false);
		expect(await textOf(rolePath)).toBe(prompt);
	});
});
