import { chmod, copyFile, link, mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type FullConfig, loadOpenConfigSource, type ModelField } from "../test_support/host_config_modules.ts";

// Slice 17, One config file sets the models, and the page edits it (ADR-0060): the file, its reload, and its save.

const NOW = 1_700_000_000_000;
const FILE = `# the file of the studio
version: 1
# keys of the site job
repo_access:
  Acme/Site: [API_TOKEN] # the deploy key
models:
  orchestrator: openrouter/a/b
  # cheap and quick
  team_lead: openrouter/z-ai/glm-5.4
`;

let dir: string;
let file: string;
let changesFile: string;
let now: number;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "config-source-"));
	file = join(dir, "priority.yaml");
	changesFile = join(dir, "store.sqlite.config-changes.jsonl");
	now = NOW;
	await writeFile(file, FILE);
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const open = async (path = file, log = changesFile) => (await loadOpenConfigSource())({ file: path, changesFile: log, now: () => now });
const withModels = (config: FullConfig, models: Partial<Record<ModelField, string>>): FullConfig => ({ ...config, models });
const logLines = async () => (await readFile(changesFile, "utf8").catch(() => "")).split("\n").filter(Boolean);

/** A change of the file by hand, with a later time of change, whatever the clock of the disk does. */
async function editByHand(text: string): Promise<void> {
	await writeFile(file, text);
	const later = new Date((await stat(file)).mtimeMs + 2_000);
	await utimes(file, later, later);
}

describe("read", () => {
	it("gives the values of the file, and reads it again after a hand edit", async () => {
		const source = await open();
		const first = source.read();
		expect(first.config.models.teamLead).toBe("openrouter/z-ai/glm-5.4");
		expect(first.error).toBeUndefined();
		await editByHand(FILE.replace("glm-5.4", "glm-6"));
		const second = source.read();
		expect(second.config.models.teamLead).toBe("openrouter/z-ai/glm-6");
		expect(second.hash).not.toBe(first.hash);
	});

	it("gives no value and no error with no file", async () => {
		const read = (await open(join(dir, "none.yaml"))).read();
		expect(read.config.models).toEqual({});
		expect(read.error).toBeUndefined();
	});

	it("gives no value of a bad file, also not its good ones, and says the cause", async () => {
		await writeFile(file, `${FILE}extra_field: 1\n`);
		const read = (await open()).read();
		expect(read.config.models).toEqual({});
		expect(read.error).toMatch(/extra_field/);
	});

	it("shows the same values and hash on a second host with a copy of the file", async () => {
		const other = join(dir, "second");
		await mkdir(other);
		await copyFile(file, join(other, "priority.yaml"));
		const first = (await open()).read();
		const second = (await open(join(other, "priority.yaml"), join(other, "changes.jsonl"))).read();
		expect(second.config.models).toEqual({ orchestrator: "openrouter/a/b", teamLead: "openrouter/z-ai/glm-5.4" });
		expect([second.config.models, second.hash]).toEqual([first.config.models, first.hash]);
	});
});

describe("save", () => {
	it("writes the values, keeps each comment and repo_access as written, and adds one change line", async () => {
		const source = await open();
		const { config, hash } = source.read();
		expect(source.save(withModels(config, { orchestrator: "openrouter/a/b", teamLead: "openrouter/mistralai/mistral-5-flash", subAgent: "openrouter/s/a" }), hash)).toBe("saved");
		const text = await readFile(file, "utf8");
		for (const kept of ["# the file of the studio", "# keys of the site job", "# cheap and quick"]) expect(text).toContain(kept);
		// The library may pad a flow list, and the key keeps its letter case and its comment.
		expect(text).toMatch(/Acme\/Site: \[ ?API_TOKEN ?\] # the deploy key/);
		expect((await open()).read().config.models).toEqual({ orchestrator: "openrouter/a/b", teamLead: "openrouter/mistralai/mistral-5-flash", subAgent: "openrouter/s/a" });
		expect(source.read().config.models.teamLead).toBe("openrouter/mistralai/mistral-5-flash");
		const lines = await logLines();
		expect(lines).toHaveLength(1);
		expect(JSON.parse(lines[0]!)).toEqual({ time: NOW, author: "engineer", changed: ["teamLead", "subAgent"] });
		// no temporary file stays
		expect((await readdir(dir)).sort()).toEqual(["priority.yaml", "store.sqlite.config-changes.jsonl"]);
	});

	it("replaces the file, and does not write into the old one", async () => {
		const old = join(dir, "old.yaml");
		await link(file, old);
		const source = await open();
		const { config, hash } = source.read();
		expect(source.save(withModels(config, { teamLead: "openrouter/a/b" }), hash)).toBe("saved");
		expect(await readFile(old, "utf8")).toBe(FILE);
		expect(await readFile(file, "utf8")).not.toBe(FILE);
	});

	it("removes a model that the next values leave out", async () => {
		const source = await open();
		const { config, hash } = source.read();
		expect(source.save(withModels(config, { orchestrator: "openrouter/a/b" }), hash)).toBe("saved");
		expect((await open()).read().config.models).toEqual({ orchestrator: "openrouter/a/b" });
		expect(await readFile(file, "utf8")).not.toContain("team_lead:");
	});

	it("makes a missing file with version 1", async () => {
		const missing = join(dir, "new.yaml");
		const source = await open(missing);
		const { config, hash } = source.read();
		expect(source.save(withModels(config, { teamLead: "openrouter/a/b" }), hash)).toBe("saved");
		const read = (await open(missing)).read();
		expect(read.error).toBeUndefined();
		expect(read.config.models).toEqual({ teamLead: "openrouter/a/b" });
	});

	it("writes nothing over a file that changed since the read", async () => {
		const source = await open();
		const { config, hash } = source.read();
		const edited = FILE.replace("glm-5.4", "glm-6");
		await editByHand(edited);
		expect(source.save(withModels(config, { teamLead: "openrouter/a/b" }), hash)).toBe("changed");
		expect(await readFile(file, "utf8")).toBe(edited);
		expect(await logLines()).toEqual([]);
	});

	it("writes nothing over a bad file, also with the hash of that file", async () => {
		const bad = `${FILE}extra_field: 1\n`;
		await writeFile(file, bad);
		const source = await open();
		const { config, hash } = source.read();
		expect(source.save(withModels(config, { teamLead: "openrouter/a/b" }), hash)).toBe("refused");
		expect(await readFile(file, "utf8")).toBe(bad);
		expect(await logLines()).toEqual([]);
	});

	it("writes nothing for a value that the file schema refuses", async () => {
		const source = await open();
		const { config, hash } = source.read();
		expect(source.save(withModels(config, { teamLead: "no-provider" }), hash)).toBe("refused");
		expect(await readFile(file, "utf8")).toBe(FILE);
	});

	it("gives the newest change first, up to the limit, also to a later host run", async () => {
		const source = await open();
		for (const [at, model] of ["openrouter/a/1", "openrouter/a/2", "openrouter/a/3"].entries()) {
			now = NOW + at;
			const { config, hash } = source.read();
			expect(source.save(withModels(config, { teamLead: model }), hash)).toBe("saved");
		}
		expect((await open()).changes(2).map((change) => change.time)).toEqual([NOW + 2, NOW + 1]);
		expect((await open(file, join(dir, "no-log.jsonl"))).changes(2)).toEqual([]);
	});
});

/** Each file holds its comments as `#c<n>`, so a lost or doubled one shows. Each case names a place that a save edits. */
const COMMENTED: [string, string][] = [
	["an empty models key over commented models", "#c1\nversion: 1\nmodels: #c2\n  #c3 orchestrator: openrouter/x/y\n  #c4 team_lead: openrouter/x/y\nrepos: [] #c5\n#c6\n"],
	["an empty models key at the end", "version: 1\nmodels:\n  #c1\n\n  #c2\n"],
	["a null models value", "version: 1\n#c1\nmodels: ~ #c2\n#c3\n"],
	["an empty flow map", "version: 1\nmodels: {} #c1\n#c2\n"],
	["no models key", "#c1\n\n#c2\nversion: 1 #c3\n#c4\n"],
	["comments around each model", "#c1\nversion: 1\nmodels: #c2\n  #c3\n  orchestrator: openrouter/a/b #c4\n  #c5\n  team_lead: openrouter/a/c #c6\n  #c7\n  sub_agent: openrouter/a/d #c8\n  #c9\n\n#c10\nrepos: #c11\n  #c12\n  - acme/site #c13\n  #c14\n  - acme/two #c15\n#c16\n"],
	["comments between a key and its value", "version: 1\nmodels:\n  #c1\n  orchestrator: #c2\n    #c3\n    openrouter/a/b\n  team_lead:\n    #c4\n    openrouter/a/c\n"],
	["a flow map with models", "version: 1\nmodels: { team_lead: openrouter/a/c } #c1\n"],
	["a document end", "---\n#c1\nversion: 1\nmodels:\n  team_lead: openrouter/a/c #c2\n...\n#c3\n"],
];
const EDITS: [string, Partial<Record<ModelField, string>>, string[]][] = [
	["sets each model", { orchestrator: "openrouter/n/o", teamLead: "openrouter/n/t", subAgent: "openrouter/n/s" }, ["acme/site", "acme/two"]],
	["sets one model and removes the others", { teamLead: "openrouter/n/t" }, ["acme/two"]],
	["removes each model and each repo", {}, []],
	["changes the repos", { orchestrator: "openrouter/n/o" }, ["acme/new", "acme/two"]],
];
const comments = (text: string) => [...text.matchAll(/#c\d+/g)].map((found) => found[0]).sort();

describe.each(COMMENTED)("a save over %s", (_name, text) => {
	it.each(EDITS)("%s, and keeps each comment once", async (_edit, models, repos) => {
		await writeFile(file, text);
		const source = await open();
		const { config, hash, error } = source.read();
		expect(error).toBeUndefined();
		expect(source.save({ ...config, models, repos }, hash)).toBe("saved");
		const written = await readFile(file, "utf8");
		expect(comments(written)).toEqual(comments(text));
		const after = source.read();
		expect([after.error, after.config.models, after.config.repos]).toEqual([undefined, models, repos]);
	});
});

describe("the mode of the file", () => {
	it.each([0o600, 0o640, 0o666])("stays %o over a save", async (mode) => {
		await chmod(file, mode);
		const source = await open();
		const { config, hash } = source.read();
		expect(source.save(withModels(config, { teamLead: "openrouter/a/b" }), hash)).toBe("saved");
		expect((await stat(file)).mode & 0o777).toBe(mode);
		expect((await readdir(dir)).sort()).toEqual(["priority.yaml", "store.sqlite.config-changes.jsonl"]);
	});
});
