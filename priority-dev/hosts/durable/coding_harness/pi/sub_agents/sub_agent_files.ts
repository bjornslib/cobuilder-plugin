// The agent type files that give each built-in sub agent type of pi-subagents the sub agent model of the host. A file replaces the built-in type, so each
// one is a copy of that type: its description, tools, prompt, and prompt mode. A file of the work folder wins over it.
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import type { HarnessCommand } from "../../coding_harness.ts";

const TYPES = ["general-purpose", "Explore", "Plan"].map((type) => ({ file: `${type}.md`, text: readFileSync(new URL(`./${type}.md`, import.meta.url), "utf8") }));

/** One file of each built-in type for the agent folder of a team lead, on `model`. */
export function subAgentFiles(agentDir: string, model: string): HarnessCommand["files"] {
	// A function, so that a `$` in the model name stays as written.
	return TYPES.map(({ file, text }) => ({ path: posix.join(agentDir, "agents", file), text: text.replace("---\n", () => `---\nmodel: ${JSON.stringify(model)}\n`) }));
}
