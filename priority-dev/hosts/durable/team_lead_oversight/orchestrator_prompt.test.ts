import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { orchestratorPromptScene } from "../test_support/orchestrator_prompt_scene.ts";

// Slice 27: the orchestrator starts knowing its role. The instructions that the model receives come from the authored prompt
// priority-dev/agents/orchestrator.md and the reply rules of orchestrator_judgement/orchestrator_instructions.md, at each start of the host.
// No test pins the wording of the prompt.

const JUDGEMENT = join(import.meta.dirname, "..", "orchestrator_judgement");
const PROMPT_FILE = join(import.meta.dirname, "../../..", "agents", "orchestrator.md");
const RULES_FILE = join(JUDGEMENT, "orchestrator_instructions.md");
/** The tools of a coding harness, and `agents` of the slice 1 host. The host cannot tell these: the orchestrator does not have them. */
const HARNESS_TOOLS = ["agents", "bash", "edit", "grep", "read", "subagent", "write"];

const linesOf = (text: string) => text.split("\n").map((line) => line.trim()).filter((line) => line !== "");
/** A line that only marks where the host puts the reply rules is not text of the prompt. */
const MARKER = /^(<!--.*-->|\{\{.*\}\})$/;

function authoredPrompt(): string {
	expect(existsSync(PROMPT_FILE), "priority-dev/agents/orchestrator.md exists").toBe(true);
	return readFileSync(PROMPT_FILE, "utf8");
}

const unnamedIn = (text: string, names: string[]) => names.filter((name) => !new RegExp(`\\b${name}\\b`).test(text));

describe("the instructions that the orchestrator model receives", () => {
	const scene = orchestratorPromptScene();

	it("hold each line of agents/orchestrator.md and each reply rule", async () => {
		const file = linesOf(authoredPrompt()).filter((line) => !MARKER.test(line));
		expect(file).not.toEqual([]);
		const built = linesOf((await scene.ask("built")).instructions);
		expect([...file, ...linesOf(readFileSync(RULES_FILE, "utf8"))].filter((line) => !built.includes(line)), "lines that the instructions lack").toEqual([]);
	});

	it("hold no line from another source than those two files", async () => {
		const sources = [...linesOf(authoredPrompt()), ...linesOf(readFileSync(RULES_FILE, "utf8"))];
		const built = linesOf((await scene.ask("sources")).instructions);
		expect(built).not.toEqual([]);
		expect(built.filter((line) => !sources.includes(line)), "lines that no authored file holds").toEqual([]);
	});

	it("do not come from orchestrator_judgement/goal_instructions.md, which is gone", () => {
		expect(existsSync(join(JUDGEMENT, "goal_instructions.md"))).toBe(false);
	});

	it("have four parts in the file (role, goals, process, tools): the reply rules are in the third, and the fourth names each tool of the host", async () => {
		let headings = linesOf(authoredPrompt()).filter((line) => /^#{1,6} /.test(line));
		if (headings[0]?.startsWith("# ")) headings = headings.slice(1);
		expect(headings, "the headings of the four parts, after an optional title").toHaveLength(4);
		expect(new Set(headings.map((heading) => heading.indexOf(" "))).size, "the four parts have one heading level").toBe(1);

		const request = await scene.ask("parts");
		const built = linesOf(request.instructions);
		const starts = headings.map((heading) => built.indexOf(heading));
		expect(starts.every((start, part) => start > (part === 0 ? -1 : starts[part - 1]!)), "the parts are in the instructions, in file order").toBe(true);
		const parts = starts.map((start, part) => built.slice(start + 1, starts[part + 1]));
		expect(parts.map((part) => part.length > 0)).toEqual([true, true, true, true]);
		expect(linesOf(readFileSync(RULES_FILE, "utf8")).filter((line) => !parts[2]!.includes(line)), "reply rules outside the process part").toEqual([]);
		expect(unnamedIn(parts[3]!.join("\n"), request.tools.map((tool) => tool.name)), "tools that the tools part does not name").toEqual([]);
	});

	it("name each tool that the host gives the orchestrator, and agents/orchestrator.md names no other tool", async () => {
		const prompt = authoredPrompt();
		const request = await scene.ask("tools");
		const names = request.tools.map((tool) => tool.name);
		expect(names).toContain("steer_team_lead");
		expect(unnamedIn(request.instructions, names), "tools that the instructions do not name").toEqual([]);

		// A word with an underscore is a tool of the orchestrator, or a parameter of one.
		const parameters = request.tools.flatMap((tool) => ("properties" in tool.parameters && typeof tool.parameters.properties === "object" ? Object.keys(tool.parameters.properties ?? {}) : []));
		const known = [...names, ...parameters];
		const unknown = (prompt.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []).filter((word) => !known.includes(word));
		const harness = [...prompt.matchAll(/`([a-z]+)`/g)].map((found) => found[1]!).filter((word) => HARNESS_TOOLS.includes(word) && !names.includes(word));
		expect([...unknown, ...harness], "tool names in the prompt that the orchestrator does not have").toEqual([]);
	});
});

describe("a host that opens an existing store", () => {
	const scene = orchestratorPromptScene();

	it("sets the instructions that it is given now", async () => {
		expect((await scene.ask("store", { instructions: "First instructions." })).instructions).toBe("First instructions.");
		expect((await scene.ask("store", { instructions: "Second instructions." })).instructions).toBe("Second instructions.");
	});

	it("sets the instructions of the current files when it is given none", async () => {
		const current = (await scene.ask("new")).instructions;
		expect((await scene.ask("old", { instructions: "Instructions of an earlier version." })).instructions).toBe("Instructions of an earlier version.");
		expect((await scene.ask("old")).instructions).toBe(current);
	});
});
