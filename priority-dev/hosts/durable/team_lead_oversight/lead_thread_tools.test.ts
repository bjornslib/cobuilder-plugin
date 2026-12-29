import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { orchestratorPromptScene } from "../test_support/orchestrator_prompt_scene.ts";
import { openLeadExtension, writtenLeadFolder } from "../test_support/team_lead_extension_scene.ts";

// openrig-borrowings slice 2 (ADR-0065): the tools and the prompts name no field and no limit that is gone. No test pins the wording.

const PROMPT_FILE = join(import.meta.dirname, "../../..", "agents", "orchestrator.md");

describe("the steer tool of the orchestrator", () => {
	const scene = orchestratorPromptScene();

	it("takes the lead and the text only", async () => {
		const tool = (await scene.ask("steer-tool")).tools.find((found) => found.name === "steer_team_lead");
		expect(Object.keys((tool?.parameters as { properties: object }).properties)).toEqual(["childId", "text"]);
	});

	it("is described in agents/orchestrator.md with no field that it does not take", () => {
		const prompt = readFileSync(PROMPT_FILE, "utf8");
		expect(["followsD1", "stepIds", "readingHash"].filter((field) => prompt.includes(field))).toEqual([]);
	});
});

describe("the board tools of a team lead", () => {
	it("name no limit of length in a parameter", async () => {
		const folder = await writtenLeadFolder("limits");
		const lead = await openLeadExtension(folder.agentDir, "rpc");
		onTestFinished(async () => {
			vi.unstubAllEnvs();
			await lead.close();
			await folder.remove();
		});
		const parameters = JSON.stringify(lead.tools().map((tool) => tool.parameters));
		expect(parameters).not.toMatch(/at most \d+ characters/i);
	});
});
