import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const DURABLE_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The files that carry Pi facts outside the Pi adapter. None may keep one once the adapter owns it. */
const FILES = [
	"stop_delivery/rpc_team_lead_route.ts",
	"stop_delivery/board_dialog.ts",
	"stop_delivery/team_lead_route.ts",
	"stop_delivery/child_reading.ts",
	"stop_delivery/model_check.ts",
	"secret_sharing/team_lead_launch.ts",
	"secret_sharing/team_lead_launch.sh",
	"team_lead_sandbox/team_lead_agent_dir.ts",
];

/** Pi words, flags, events, and fields. "session" is not listed: the route's job folder is named so. */
const FACTS = [
	/\bpi\b/gi,
	/\bPI_[A-Z_]+/g,
	/--(mode|session|no-session|no-mcp|no-extensions|no-skills|tools|provider|model)\b/g,
	/agent_(settled|start|end)/g,
	/extension_ui_(request|response)/g,
	/streamingBehavior|disposition/g,
	/["'](prompt|response|editor|assistant|toolResult|toolCall|extensions)["']/g,
	/priority-board/g,
	/\.jsonl\b/g,
	/\+grep|\+find/g,
	// How a role prompt reaches a lead is a fact of the adapter.
	/before_agent_start|systemPromptOptions|appendSystemPrompt|--(append-)?system-prompt/g,
];

const PI_DIR = join(DURABLE_DIR, "coding_harness", "pi");

describe("the Pi facts outside the Pi adapter", () => {
	it("are absent from the route and the launch", () => {
		const offenders = FILES.flatMap((file) => {
			const text = readFileSync(join(DURABLE_DIR, file), "utf8");
			return FACTS.flatMap((fact) => [...text.matchAll(fact)].map((match) => `${file}: ${match[0]}`));
		});
		expect(offenders).toEqual([]);
	});

	// Openrig slice 25: only the adapter parses a session file, so the own session reader and its route hold no fact of the Pi format.
	it("are absent from the own session reader and the conversation route", () => {
		const files = ["conversation_view/own_session_entries.ts", "conversation_view/conversation_route.ts"];
		expect(files.filter((file) => !existsSync(join(DURABLE_DIR, file)))).toEqual([]);
		const offenders = files.flatMap((file) => {
			const text = readFileSync(join(DURABLE_DIR, file), "utf8");
			return [...FACTS, /JSON\.parse|toolCallId|toolName|parentId/g].flatMap((fact) => [...text.matchAll(fact)].map((match) => `${file}: ${match[0]}`));
		});
		expect(offenders).toEqual([]);
	});

	it("are found by the patterns in the Pi adapter, so the patterns are not dead", () => {
		expect(existsSync(PI_DIR), "coding_harness/pi/ does not exist yet").toBe(true);
		const piText = readdirSync(PI_DIR)
			.filter((name) => name.endsWith(".ts"))
			.map((name) => readFileSync(join(PI_DIR, name), "utf8"))
			.join("\n");
		const matched = FACTS.filter((fact) => piText.search(fact) >= 0);
		expect(matched.length).toBeGreaterThanOrEqual(5);
	});
});
