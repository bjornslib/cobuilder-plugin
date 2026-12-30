import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { teamLeadArgv } from "../../../hosts/durable/secret_sharing/team_lead_launch.ts";
import { openSandboxFixture, type SandboxFixture } from "../../../hosts/durable/test_support/sandbox_launch_fixture.ts";
import { roleFileName } from "../../../hosts/durable/test_support/team_lead_extension_scene.ts";
import { teamLeadAgentDir } from "../../../hosts/durable/team_lead_sandbox/team_lead_sandbox.ts";
import { EXTENSION_FILE, loadPrepareSandboxedLead } from "../test_support/pi_lead_modules.ts";

let f: SandboxFixture;

beforeEach(async () => {
	f = await openSandboxFixture();
});

afterEach(async () => {
	await f.close();
});

const options = () => ({ ...f.sandboxedLaunchOptions, names: ["SECRET_A"], sessionFile: f.sessionFile, workDir: f.workDir });

async function filesOf(folder: string): Promise<string[]> {
	const entries = await readdir(folder, { recursive: true, withFileTypes: true });
	return entries.filter((entry) => entry.isFile()).map((entry) => relative(folder, join(entry.parentPath, entry.name))).sort();
}

describe("the launch of the sandboxed lead run", () => {
	it("starts with the bwrap arguments and the environment of teamLeadArgv today", async () => {
		const prepare = await loadPrepareSandboxedLead();
		await f.launch(teamLeadArgv(options()));
		const today = await f.seen();
		const argv = await prepare(options());
		expect(argv).toEqual(teamLeadArgv(options()));
		await f.launch(argv);
		const calls = await f.bwrapCalls();
		expect(calls).toHaveLength(2);
		expect(calls[1]).toEqual(calls[0]);
		expect((await f.seen())?.env).toEqual(today?.env);
	});

	it("adds only the files of the lead to its fresh agent folder, and leaves the template as it was", async () => {
		const prepare = await loadPrepareSandboxedLead();
		const template = await filesOf(f.template);
		await f.launch(await prepare(options()));
		const agentDir = teamLeadAgentDir(f.sessionFile);
		const added = join("extensions", "priority-board.ts");
		// Openrig slice 35: the packages of the template are bound read-only, not copied.
		const copied = template.filter((file) => !file.startsWith("npm/"));
		expect(await filesOf(agentDir)).toEqual([...copied, added, join("extensions", roleFileName()), join("extensions", "openrouter-routing.ts")].sort());
		expect(await readFile(join(agentDir, added), "utf8")).toBe(await readFile(EXTENSION_FILE, "utf8"));
		expect(await filesOf(f.template)).toEqual(template);
	});

	it("adds the extension to the agent folder that an earlier start already made", async () => {
		const prepare = await loadPrepareSandboxedLead();
		await f.launch(teamLeadArgv(options()));
		await f.launch(await prepare(options()));
		expect(await filesOf(teamLeadAgentDir(f.sessionFile))).toContain(join("extensions", "priority-board.ts"));
	});
});
