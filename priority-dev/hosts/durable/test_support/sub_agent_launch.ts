// A team lead whose files the real launch script wrote: `teamLeadArgv` with a sandbox, run by bash with a fake `bwrap` and a fake `pi`.
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { parseFrontmatter } from "@earendil-works/pi-coding-agent";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { teamLeadArgv } from "../secret_sharing/team_lead_launch.ts";
import { teamLeadAgentDir } from "../team_lead_sandbox/team_lead_sandbox.ts";
import type { SandboxFixture } from "./sandbox_launch_fixture.ts";

/** The built-in sub agent types of pi-subagents. */
export const BUILT_IN = ["general-purpose", "Explore", "Plan"] as const;

export const each = <T>(value: T): Record<(typeof BUILT_IN)[number], T> => ({ "general-purpose": value, Explore: value, Plan: value });

/** The argv of a sandboxed team lead of the fixture whose sub agents start on `subAgentModel`. */
export function leadArgvWith(f: SandboxFixture, subAgentModel: string | undefined): string[] {
	const options = { ...f.sandboxedLaunchOptions, names: [], sessionFile: f.sessionFile, workDir: f.workDir, codingHarness: piHarness, ...(subAgentModel === undefined ? {} : { subAgentModel }) };
	return teamLeadArgv(options);
}

/** Run the launch script, and give the agent folder of the lead. */
export async function launchLead(f: SandboxFixture, subAgentModel: string | undefined): Promise<string> {
	await f.launch(leadArgvWith(f, subAgentModel));
	return teamLeadAgentDir(f.sessionFile);
}

/** The model that each agent type file in the agent folder names, by type. No folder: no file. */
export async function agentFileModels(agentDir: string): Promise<Record<string, unknown>> {
	const folder = join(agentDir, "agents");
	const files = await readdir(folder).catch(() => [] as string[]);
	const models: Record<string, unknown> = {};
	for (const file of files) {
		const { frontmatter } = parseFrontmatter<{ name?: string; model?: string }>(await readFile(join(folder, file), "utf8"));
		models[frontmatter.name ?? basename(file, ".md")] = frontmatter.model;
	}
	return models;
}
