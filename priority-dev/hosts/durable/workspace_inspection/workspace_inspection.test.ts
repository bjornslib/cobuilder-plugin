import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import {
	INSPECTION_ANSWER,
	INSPECTOR_FLAGS,
	inspectionProcessPort,
	inspectionTools,
	loadInspectionArgv,
	loadInspectWorkspaceAt,
	loadTeamLeadFolder,
} from "../test_support/inspection_modules.ts";
import { sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";

const exec = promisify(execFile);
// Slice 21. A fresh `pi -p` session in the folder of the team lead answers one question of the orchestrator. It has only the read, grep, find,
// and ls tools, and no session file, extension, skill, or MCP. The tests pin the argv, the result, and the folder; never the preamble wording.

const QUESTION = "Which tests fail in reader.test.ts?";
const MODEL = "ollama/inspector-model";
const FOLDER = "/work/app";
const REF = { route: "R2a" as const, sessionFile: TEAM_LEAD_FILE };

describe("INSPECTION_TOOLS and inspectionArgv", () => {
	it("lists the four read-only tools", async () => {
		expect(await inspectionTools()).toEqual(["read", "grep", "find", "ls"]);
	});

	it("gives the flags of the inspector session in order, then the model, then one prompt", async () => {
		const argv = (await loadInspectionArgv())(QUESTION, MODEL, undefined, FOLDER);
		expect(argv.slice(-INSPECTOR_FLAGS.length - 2)).toEqual([...INSPECTOR_FLAGS, MODEL, expect.any(String)]);
		expect(argv).toContain(FOLDER);
		expect(argv.length).toBeGreaterThan(INSPECTOR_FLAGS.length + 2);
	});

	it("puts the question into the prompt after a fixed preamble", async () => {
		const inspectionArgv = await loadInspectionArgv();
		const prompt = inspectionArgv(QUESTION, MODEL, undefined, FOLDER).at(-1) ?? "";
		const other = "Does src/queue.ts keep the newest stop?";
		const otherPrompt = inspectionArgv(other, MODEL, undefined, FOLDER).at(-1) ?? "";
		expect(prompt).toContain(QUESTION);
		expect(prompt.length).toBeGreaterThan(QUESTION.length);
		expect(prompt.indexOf(QUESTION)).toBeGreaterThan(0);
		expect(prompt.replace(QUESTION, "")).toBe(otherPrompt.replace(other, ""));
	});
});

describe("inspectWorkspaceAt", () => {
	it("runs the argv of inspectionArgv once, in the folder, with a default timeout of 300000 ms", async () => {
		const [inspectWorkspaceAt, inspectionArgv] = [await loadInspectWorkspaceAt(), await loadInspectionArgv()];
		const fake = inspectionProcessPort({});
		await inspectWorkspaceAt(fake.port, FOLDER, QUESTION, { model: MODEL });
		expect(fake.calls).toEqual([{ argv: inspectionArgv(QUESTION, MODEL, undefined, FOLDER), cwd: FOLDER, timeoutMs: 300_000 }]);
	});
	it("runs the fake pi in the team lead folder when the process port ignores cwd", async () => {
		const dir = await realpath(await mkdtemp(join(tmpdir(), "inspection-folder-")));
		const folder = join(dir, "team-lead-work");
		const bin = join(dir, "bin");
		const pi = join(bin, "pi");
		try {
			await mkdir(folder);
			await mkdir(bin);
			await writeFile(pi, "#!/bin/sh\npwd\n");
			await chmod(pi, 0o755);
			const port: ProcessPort = {
				async run(argv, options) {
					const { stdout } = await exec(argv[0] ?? "", argv.slice(1), {
						cwd: dir,
						env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` },
						timeout: options.timeoutMs,
					});
					return { exitCode: 0, stdout, stderr: "" };
				},
			};
			const result = await (await loadInspectWorkspaceAt())(port, folder, QUESTION, { model: MODEL });
			expect(result).toEqual({ ok: true, answer: folder });
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});

	it("passes a timeout that the caller gives", async () => {
		const fake = inspectionProcessPort({});
		await (await loadInspectWorkspaceAt())(fake.port, FOLDER, QUESTION, { model: MODEL, timeoutMs: 5_000 });
		expect(fake.calls.map((call) => call.timeoutMs)).toEqual([5_000]);
	});

	it("gives ok with the trimmed stdout for exit 0", async () => {
		const fake = inspectionProcessPort({}, { exitCode: 0, stdout: `\n  ${INSPECTION_ANSWER}  \n\n` });
		expect(await (await loadInspectWorkspaceAt())(fake.port, FOLDER, QUESTION, { model: MODEL })).toEqual({ ok: true, answer: INSPECTION_ANSWER });
	});

	it.each([
		["a nonzero exit", { exitCode: 1, stdout: INSPECTION_ANSWER, stderr: "model not found" }],
		["a blank stdout", { exitCode: 0, stdout: " \n\t\n" }],
		["a port that throws", "throw" as const],
	])("gives ok false with a short reason for %s, and never throws", async (_name, reply) => {
		const fake = inspectionProcessPort({}, reply);
		const result = await (await loadInspectWorkspaceAt())(fake.port, FOLDER, QUESTION, { model: MODEL });
		expect(result.ok).toBe(false);
		const reason = "reason" in result ? result.reason : undefined;
		expect(typeof reason).toBe("string");
		expect(String(reason).trim()).not.toBe("");
		expect(String(reason)).not.toContain(INSPECTION_ANSWER);
	});
});

describe("teamLeadFolder", () => {
	it("gives the cwd of the session header, read through the port on the machine of the team lead", async () => {
		const fake = inspectionProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() });
		expect(await (await loadTeamLeadFolder())(fake.port, REF)).toBe(FOLDER);
		expect(fake.calls.length).toBeGreaterThan(0);
		expect(fake.calls.every((call) => call.argv.includes(TEAM_LEAD_FILE))).toBe(true);
	});

	it.each([
		["a header with no cwd", `${JSON.stringify({ type: "session", version: 3, id: "sess-1", timestamp: "2026-12-12T09:00:00.000Z" })}\n`],
		["a first line that is not JSON", "not json\n"],
		["an empty file", ""],
	])("gives null for %s", async (_name, text) => {
		const fake = inspectionProcessPort({ [TEAM_LEAD_FILE]: text });
		expect(await (await loadTeamLeadFolder())(fake.port, REF)).toBeNull();
	});

	it("gives null when the file cannot be read, and when the ref names no session file", async () => {
		const teamLeadFolder = await loadTeamLeadFolder();
		const fake = inspectionProcessPort({});
		expect(await teamLeadFolder(fake.port, REF)).toBeNull();
		const throwing: ProcessPort = {
			run: async () => {
				throw new Error("ssh failed");
			},
		};
		expect(await teamLeadFolder(throwing, REF)).toBeNull();
		expect(await teamLeadFolder(fake.port, { route: "R2a" })).toBeNull();
	});
});
