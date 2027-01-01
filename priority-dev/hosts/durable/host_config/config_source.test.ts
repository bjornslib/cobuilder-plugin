import { chmod, copyFile, link, lstat, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

const M = "openrouter/m"; // also an owner/name, so a repo can alias it
const N = "openrouter/n";
type Models = Partial<Record<ModelField, string>>;
const V11 = "%YAML 1.1\n---\n";
/** A file with anchors, and the models that it gives. */
const ALIASED: [string, string, Models][] = [
	["an alias of another role", `version: 1\nmodels:\n  orchestrator: &m ${M} #c1\n  team_lead: *m #c2\n`, { orchestrator: M, teamLead: M }],
	["an anchor in repos", `version: 1\nrepos:\n  - &m ${M}\nmodels:\n  orchestrator: *m\n  team_lead: *m\n`, { orchestrator: M, teamLead: M }],
	["an anchor in models that repos use", `version: 1\nmodels:\n  orchestrator: &m ${M}\n  team_lead: ${M}\nrepos:\n  - *m\n`, { orchestrator: M, teamLead: M }],
	["an anchor in repo_access", `version: 1\nrepo_access:\n  acme/site: &names [API_TOKEN]\n  acme/two: *names\nmodels:\n  orchestrator: ${M}\n  team_lead: ${M}\n`, { orchestrator: M, teamLead: M }],
	["a models key that is an alias", `version: 1\nrepo_access: &none {}\nmodels: *none\n`, {}],
	["a merge key", `${V11}version: 1\nmodels:\n  <<: &d { orchestrator: ${M}, team_lead: ${M} } #c1\n`, { orchestrator: M, teamLead: M }],
	["a merge key with an explicit role", `${V11}version: 1\nmodels:\n  <<: [&d { orchestrator: ${M}, team_lead: openrouter/x/x }]\n  team_lead: ${M}\n`, { orchestrator: M, teamLead: M }],
];
const ROLE_EDITS: [string, (before: Models) => Models][] = [
	["changes the orchestrator", (before) => ({ ...before, orchestrator: N })],
	["changes the team lead", (before) => ({ ...before, teamLead: N })],
	["clears the orchestrator", ({ orchestrator: _gone, ...rest }) => rest],
	["clears the team lead", ({ teamLead: _gone, ...rest }) => rest],
];

describe.each(ALIASED)("a save over %s", (_name, text, models) => {
	it.each(ROLE_EDITS)("%s only", async (_edit, edit) => {
		await writeFile(file, text);
		const source = await open();
		const before = source.read();
		expect([before.error, before.config.models]).toEqual([undefined, models]);
		const next = edit(models);
		expect(source.save(withModels(before.config, next), before.hash)).toBe("saved");
		const after = source.read();
		expect(after.error).toBeUndefined();
		expect(after.config.models).toEqual(next);
		expect([after.config.repos, after.config.repoAccess]).toEqual([before.config.repos, before.config.repoAccess]);
		const written = await readFile(file, "utf8");
		expect(written.match(/#c\d/g) ?? []).toEqual(text.match(/#c\d/g) ?? []);
	});
});

it("writes nothing over a merge key in a file of YAML 1.2, which reads it as an unknown field", async () => {
	const text = `version: 1\nmodels:\n  <<: &d { team_lead: ${M} }\n`;
	await writeFile(file, text);
	const source = await open();
	const { config, hash } = source.read();
	expect(source.save(withModels(config, { teamLead: N }), hash)).toBe("refused");
	expect(await readFile(file, "utf8")).toBe(text);
});

describe("an edit that goes wrong", () => {
	afterEach(() => {
		vi.doUnmock("../host_config/yaml_edits.ts");
		vi.resetModules();
	});

	type Edits = typeof import("./yaml_edits.ts");
	const broken: [string, (real: Edits) => Partial<Edits>, RegExp][] = [
		["also changes another role", (real) => ({ setKey: (document, map, key, value) => (real.setKey(document, map, key, value), key === "team_lead" ? real.setKey(document, map, "orchestrator", N) : undefined) }), /models\.orchestrator/],
		["also changes repo_access", (real) => ({ setKey: (document, map, key, value) => (real.setKey(document, map, key, value), document.setIn(["repo_access", "Acme/Site"], ["OTHER"])) }), /repo_access/],
		["throws", () => ({ setKey: () => { throw new Error("boom in the edit"); } }), /boom in the edit/],
	];

	it.each(broken)("%s: writes nothing, logs nothing, and gives the cause", async (_name, breakIt, cause) => {
		vi.resetModules();
		vi.doMock("../host_config/yaml_edits.ts", async (original) => {
			const real = await original<Edits>();
			return { ...real, ...breakIt(real) };
		});
		const source = await open();
		const { config, hash } = source.read();
		const causes: string[] = [];
		expect(source.save(withModels(config, { ...config.models, teamLead: N }), hash, (text) => causes.push(text))).toBe("refused");
		expect(causes.join()).toMatch(cause);
		expect(await readFile(file, "utf8")).toBe(FILE);
		expect(await logLines()).toEqual([]);
	});
});

describe("a symlinked file", () => {
	it.each([["", true], [" that does not exist yet", false]])("writes the target%s, and keeps the link", async (_name, exists) => {
		const real = join(dir, "real");
		await mkdir(real);
		const target = join(real, "shared.yaml");
		const linked = join(dir, "linked.yaml");
		if (exists) await writeFile(target, FILE, { mode: 0o600 });
		await symlink("real/shared.yaml", linked);
		const source = await open(linked);
		const { config, hash } = source.read();
		expect(source.save(withModels(config, { teamLead: N }), hash)).toBe("saved");
		expect((await lstat(linked)).isSymbolicLink()).toBe(true);
		expect(parse(await readFile(target, "utf8")).models).toEqual({ team_lead: N });
		if (exists) expect((await stat(target)).mode & 0o777).toBe(0o600);
		expect(await readdir(real)).toEqual(["shared.yaml"]);
	});
});

describe("a file with CRLF line ends", () => {
	it("keeps CRLF at each line", async () => {
		await writeFile(file, FILE.replaceAll("\n", "\r\n"));
		const source = await open();
		const { config, hash } = source.read();
		expect(source.save(withModels(config, { teamLead: N, subAgent: N }), hash)).toBe("saved");
		const written = await readFile(file, "utf8");
		expect(written).toContain("\r\n");
		expect(written.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
		expect(source.read().config.models).toEqual({ teamLead: N, subAgent: N });
	});
});

// S1 Slice 3: saving models.team_lead_fallbacks

type ConfigWithFallbacks = FullConfig & { teamLeadFallbacks?: string[] };

describe("save teamLeadFallbacks", () => {
	it("writes models.team_lead_fallbacks, keeps comments and repo_access, and logs teamLeadFallbacks", async () => {
		const source = await open();
		const { config, hash } = source.read();
		const fallbacks = ["openrouter/mistralai/mistral-5-flash", "ollama/deepseek-v4-pro:0813"];
		const next: ConfigWithFallbacks = { ...config, teamLeadFallbacks: fallbacks };
		expect(source.save(next, hash)).toBe("saved");

		const written = await readFile(file, "utf8");
		for (const kept of ["# the file of the studio", "# keys of the site job", "# cheap and quick"]) expect(written).toContain(kept);
		expect(written).toMatch(/Acme\/Site: \[ ?API_TOKEN ?\] # the deploy key/);
		expect(parse(written).models.team_lead_fallbacks).toEqual(fallbacks);

		const reread = (await open()).read().config as ConfigWithFallbacks;
		expect(reread.teamLeadFallbacks).toEqual(fallbacks);
		expect(reread.models).toEqual({ orchestrator: "openrouter/a/b", teamLead: "openrouter/z-ai/glm-5.4" });

		const lines = await logLines();
		expect(lines).toHaveLength(1);
		expect(JSON.parse(lines[0]!)).toEqual({ time: NOW, author: "engineer", changed: ["teamLeadFallbacks"] });
	});

	it("removes team_lead_fallbacks when saving an empty list while preserving comments and other fields", async () => {
		const withFallbacks = `# top comment
version: 1
# keys comment
repo_access:
  Acme/Site: [API_TOKEN] # the deploy key
models:
  orchestrator: openrouter/a/b # keep orch
  # keep lead comment
  team_lead: openrouter/z-ai/glm-5.4
  # before fallbacks
  team_lead_fallbacks:
    - openrouter/mistralai/mistral-5-flash
    - ollama/deepseek-v4-pro:0813
# bottom comment
`;
		await writeFile(file, withFallbacks);
		const source = await open();
		const { config, hash } = source.read();
		expect((config as ConfigWithFallbacks).teamLeadFallbacks).toEqual(["openrouter/mistralai/mistral-5-flash", "ollama/deepseek-v4-pro:0813"]);

		const next: ConfigWithFallbacks = { ...config, teamLeadFallbacks: [] };
		expect(source.save(next, hash)).toBe("saved");

		const written = await readFile(file, "utf8");
		expect(written).not.toContain("team_lead_fallbacks");
		for (const kept of ["# top comment", "# keys comment", "# keep orch", "# keep lead comment", "# before fallbacks", "# bottom comment"]) {
			expect(written).toContain(kept);
		}
		expect(written).toMatch(/Acme\/Site: \[ ?API_TOKEN ?\] # the deploy key/);
		expect(parse(written).models).toEqual({ orchestrator: "openrouter/a/b", team_lead: "openrouter/z-ai/glm-5.4" });
		expect(((await open()).read().config as ConfigWithFallbacks).teamLeadFallbacks).toBeUndefined();

		const lines = await logLines();
		expect(lines).toHaveLength(1);
		expect(JSON.parse(lines[0]!)).toEqual({ time: NOW, author: "engineer", changed: ["teamLeadFallbacks"] });
	});
});
