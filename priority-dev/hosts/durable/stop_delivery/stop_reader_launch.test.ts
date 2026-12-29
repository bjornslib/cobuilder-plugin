import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { stopReaderWrap } from "./stop_reader_launch.ts";

const run = promisify(execFile);
let home: string;

// A fake machine: its .env, its copy of priority-dev, and a fake `uv` that prints what it was started with.
beforeAll(async () => {
	home = await mkdtemp(join(tmpdir(), "stop-reader-"));
	await mkdir(join(home, "priority-dev-vision", "priority-dev"), { recursive: true });
	await mkdir(join(home, "bin"));
	await writeFile(join(home, "priority-dev-vision", ".env"), "OPENROUTER_API_KEY=or-key-abc\nOLLAMA_API_KEY=ol-key-abc\nLLM_BASE_URL=https://stale.example/v1\n");
	await writeFile(join(home, "other.env"), "OPENROUTER_API_KEY=other-key\n");
	await mkdir(join(home, "alt", "priority-dev"), { recursive: true });
	await writeFile(join(home, "alt", ".env"), "OPENROUTER_API_KEY=alt-key\n");
	await writeFile(join(home, "bin", "uv"), '#!/bin/sh\necho "$LLM_PROVIDER|$LLM_BASE_URL|$LLM_MODEL|$LLM_API_KEY|$PWD|$*"\n');
	await chmod(join(home, "bin", "uv"), 0o755);
});
afterAll(() => rm(home, { recursive: true, force: true }));

async function launch(model: string, envFile?: string, folder?: string): Promise<string[]> {
	const [command, ...args] = stopReaderWrap(model, envFile, folder)(["priority", "read", "/s/a b.jsonl"]) as string[];
	const { stdout } = await run(command as string, args, { env: { HOME: home, PATH: `${join(home, "bin")}:/usr/bin:/bin` } });
	return stdout.trim().split("|");
}

describe("stopReaderWrap", () => {
	it("reads through OpenRouter with the OpenRouter key of the machine, over a stale LLM_BASE_URL", async () => {
		const [provider, baseUrl, model, key, cwd, argv] = await launch("openrouter/z-ai/glm-5.4");
		expect([provider, baseUrl, model, key]).toEqual(["openrouter", "https://openrouter.ai/api/v1", "z-ai/glm-5.4", "or-key-abc"]);
		expect(cwd?.endsWith("/priority-dev-vision/priority-dev")).toBe(true);
		expect(argv).toBe("run priority read --program probes/programs/gepa-armC3s-seeded-budget5-seed7.json /s/a b.jsonl");
	});

	it("keeps ollama as an option, with its own key", async () => {
		expect((await launch("ollama/glm-5.4")).slice(0, 4)).toEqual(["inception", "https://ollama.com/v1", "glm-5.4", "ol-key-abc"]);
	});

	it("takes the key from the .env that the host names", async () => {
		expect((await launch("openrouter/z-ai/glm-5.4", join(home, "other.env")))[3]).toBe("other-key");
	});

	it("with a home folder, runs in that folder's priority-dev and takes the key from its .env", async () => {
		const [provider, , , key, cwd, argv] = await launch("openrouter/z-ai/glm-5.4", undefined, join(home, "alt"));
		expect([provider, key]).toEqual(["openrouter", "alt-key"]);
		expect(cwd?.endsWith("/alt/priority-dev")).toBe(true);
		expect(argv).toBe("run priority read --program probes/programs/gepa-armC3s-seeded-budget5-seed7.json /s/a b.jsonl");
	});

	it("runs `priority advance` with the same model and key, and with its own arguments only", async () => {
		const [command, ...args] = stopReaderWrap("openrouter/z-ai/glm-5.4")(["priority", "advance", "/s/a b.jsonl", "--log-dir", "/j/.host"]) as string[];
		const { stdout } = await run(command as string, args, { env: { HOME: home, PATH: `${join(home, "bin")}:/usr/bin:/bin` } });
		const [provider, , model, key, , argv] = stdout.trim().split("|");
		expect([provider, model, key]).toEqual(["openrouter", "z-ai/glm-5.4", "or-key-abc"]);
		expect(argv).toBe("run priority advance /s/a b.jsonl --log-dir /j/.host");
	});

	it("leaves other programs as they are, and refuses a provider it cannot read with", () => {
		expect(stopReaderWrap("openrouter/a/b")(["cat", "f"])).toEqual(["cat", "f"]);
		expect(() => stopReaderWrap("anthropic/claude")).toThrow(/anthropic/);
	});
});
