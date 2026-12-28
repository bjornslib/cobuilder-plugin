import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type LeadFolder, type LeadSession, openLeadExtension, writtenLeadFolder } from "../test_support/team_lead_extension_scene.ts";

// Slice 26: a team lead starts knowing its role, from the authored prompt priority-dev/agents/team_lead.md.
// The priority tools of a lead are the tools that its extension registers. No test pins the wording of the prompt.

const PROMPT_FILE = join(import.meta.dirname, "../../..", "agents", "team_lead.md");
/** The tools of a coding harness. A lead's prompt names none, so that another harness can use it. */
const HARNESS_TOOLS = ["agent", "agents", "bash", "edit", "find", "glob", "grep", "ls", "powershell", "read", "subagent", "task", "write"];

type Parameters = { properties?: Record<string, { enum?: string[] }> };

let folder: LeadFolder;
let lead: LeadSession;
beforeAll(async () => {
	folder = await writtenLeadFolder("role");
	lead = await openLeadExtension(folder.agentDir, "rpc");
});
afterAll(async () => {
	vi.unstubAllEnvs();
	await lead.close();
	await folder.remove();
});

function authoredPrompt(): string {
	expect(existsSync(PROMPT_FILE), "priority-dev/agents/team_lead.md exists").toBe(true);
	return readFileSync(PROMPT_FILE, "utf8");
}

const linesOf = (text: string) => text.split("\n").map((line) => line.trim()).filter((line) => line !== "");
const unnamedIn = (text: string, names: string[]) => names.filter((name) => !new RegExp(`\\b${name}\\b`).test(text));

/** The four parts of the file: the lines under each heading, after an optional title. */
function partsOf(text: string) {
	const lines = linesOf(text);
	let headings = lines.filter((line) => /^#{1,6} /.test(line));
	if (headings[0]?.startsWith("# ")) headings = headings.slice(1);
	const starts = headings.map((heading) => lines.indexOf(heading));
	return { headings, parts: starts.map((start, part) => lines.slice(start + 1, starts[part + 1])) };
}

describe("agents/team_lead.md", () => {
	it("has four parts (role, goals, process, tools) of one heading level, each with text", () => {
		const { headings, parts } = partsOf(authoredPrompt());
		expect(headings, "the headings of the four parts, after an optional title").toHaveLength(4);
		expect(new Set(headings.map((heading) => heading.indexOf(" "))).size).toBe(1);
		expect(parts.map((part) => part.length > 0)).toEqual([true, true, true, true]);
	});

	it("names in its tools part each priority tool that the extension of a lead registers", () => {
		const { parts } = partsOf(authoredPrompt());
		const names = lead.tools().map((tool) => tool.name);
		expect(names).toContain("board");
		expect(unnamedIn((parts[3] ?? []).join("\n"), names), "tools that the tools part does not name").toEqual([]);
	});

	it("names no other priority tool and no tool of a coding harness", () => {
		const prompt = authoredPrompt();
		const names = lead.tools().map((tool) => tool.name);
		// A tool, one of its parameters, or one of the actions of a parameter.
		const properties = lead.tools().flatMap((tool) => Object.entries((tool.parameters as Parameters).properties ?? {}));
		const known = [...names, ...properties.flatMap(([name, property]) => [name, ...(property.enum ?? [])])];
		const unknown = (prompt.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []).filter((word) => !known.includes(word));
		const harness = [...prompt.matchAll(/`([A-Za-z]+)`/g)].map((found) => found[1]!).filter((word) => HARNESS_TOOLS.includes(word.toLowerCase()) && !names.includes(word));
		expect([...unknown, ...harness], "tool names in the prompt that a lead does not have").toEqual([]);
	});
});
