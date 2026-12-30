import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadOpenConfigSource, loadReadConfig } from "../test_support/host_config_modules.ts";

// Slice 18, The repo list limits which repos a task may name: a config file that an earlier read of this run found, and that is gone now, cannot be
// read. It must not count as "no list", which would let each repo pass.

let dir: string;
let file: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "removed-config-"));
	file = join(dir, "priority.yaml");
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const source = async () => (await loadOpenConfigSource())({ file, changesFile: join(dir, "changes.jsonl"), now: () => 0 });
const hostRead = async () => (await loadReadConfig())(file);
const pageRead = async () => (await source()).read();

describe("a config file that is removed during a run", () => {
	it.each([
		["the host, then the host", hostRead, hostRead],
		["the page, then the host", pageRead, hostRead],
		["the host, then the page", hostRead, pageRead],
	])("is an error that names the file, read by %s", async (_who, first, second) => {
		await writeFile(file, "version: 1\nrepos:\n  - acme/site\n");
		expect((await first()).error).toBeUndefined();
		await rm(file);
		const { error, config } = await second();
		expect(error).toContain(file);
		expect(config.repos).toEqual([]);
		// Positive control: the file is read again when it is back.
		await writeFile(file, "version: 1\nrepos:\n  - acme/site\n");
		expect((await second()).config.repos).toEqual(["acme/site"]);
	});

	it("is no error for a file that was never there", async () => {
		expect((await hostRead()).error).toBeUndefined();
		expect((await pageRead()).error).toBeUndefined();
	});

	it("is not written again by a save of the page", async () => {
		await writeFile(file, "version: 1\nrepos:\n  - acme/site\n");
		const open = await source();
		const { config } = open.read();
		await rm(file);
		expect(open.save({ ...config, repos: [] }, "")).toBe("refused");
		expect(open.read().error).toContain(file);
	});
});
