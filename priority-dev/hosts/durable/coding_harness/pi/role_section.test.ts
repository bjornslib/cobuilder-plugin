import { join } from "node:path";
import type { ExtensionMode } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { baseOptions, type LeadFolder, type LeadSession, openLeadExtension, writtenLeadFolder } from "../../test_support/team_lead_extension_scene.ts";

// Slice 26: the extension of a lead adds the role prompt file beside it as a system prompt section, in mode rpc only.
// A sub agent of pi-subagents binds mode print, and copies the system prompt of its parent up to the working directory section.

const ROLE = "ROLE-7f3a first line of the role.\nThe second line of the role.";
/** The sections that Pi builds itself. An extension section of one of these names replaces the text of Pi. */
const BUILT_IN = ["preamble", "tools", "rules", "docs", "addendum", "project_context", "skills", "model", "cwd"];
const PLACEMENTS = [
	{ lead: "a sandboxed lead", machineDir: (folder: { agentDir: string }) => folder.agentDir },
	{ lead: "a lead with no sandbox", machineDir: (folder: { root: string }) => join(folder.root, "machine-agent") },
];

let folder: LeadFolder;
const opened: LeadSession[] = [];
beforeEach(async () => {
	folder = await writtenLeadFolder(ROLE);
});
afterEach(async () => {
	vi.unstubAllEnvs();
	for (const session of opened.splice(0)) await session.close();
	await folder.remove();
});

async function session(mode: ExtensionMode, machineAgentDir?: string) {
	const lead = await openLeadExtension(folder.agentDir, mode, machineAgentDir);
	opened.push(lead);
	return lead;
}

describe.each(PLACEMENTS)("the role prompt of $lead", ({ machineDir }) => {
	it("is one more system prompt section in mode rpc, after the working directory, in each run", async () => {
		const lead = await session("rpc", machineDir(folder));
		const base = baseOptions(lead.cwd);
		for (const run of [await lead.run(), await lead.run()]) {
			const added = Object.keys(run.options.sections).filter((name) => !(name in base.sections));
			expect(added, "sections that the extension adds").toHaveLength(1);
			expect(BUILT_IN).not.toContain(added[0]);
			expect(run.options.sections[added[0]!]).toContain(ROLE);
			expect(run.options.sections.kept).toBe(base.sections.kept);
			// The section is the only change: no replaced prompt and no appended text, which a sub agent would copy.
			expect(run.options.forceSystemPrompt).toBeUndefined();
			expect(run.options.customPrompt).toBeUndefined();
			expect(run.options.appendSystemPrompt).toBe(base.appendSystemPrompt);
			expect(run.messages).toEqual([]);
			expect(run.rendered.indexOf(ROLE)).toBeGreaterThan(run.rendered.indexOf("<cwd>"));
		}
		expect(lead.errors).toEqual([]);
	});

	it.each(["print", "json", "tui"] as const)("is absent in mode %s", async (mode) => {
		const lead = await session(mode, machineDir(folder));
		const run = await lead.run();
		const base = baseOptions(lead.cwd);
		expect(run.options.sections).toEqual(base.sections);
		expect(run.options.appendSystemPrompt).toBe(base.appendSystemPrompt);
		expect(run.options.forceSystemPrompt).toBeUndefined();
		expect(run.messages).toEqual([]);
		expect(run.rendered).not.toContain("ROLE-7f3a");
		expect(lead.errors).toEqual([]);
	});
});
