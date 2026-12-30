import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, lstat, mkdir, readdir, readFile, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isInside, parseBwrap } from "../test_support/bwrap_argv.ts";
import { KEY, openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { roleFileName } from "../test_support/team_lead_extension_scene.ts";
import { teamLeadAgentDir } from "../team_lead_sandbox/team_lead_sandbox.ts";
import { teamLeadArgv } from "./team_lead_launch.ts";

// Openrig slice 35, A restarted team lead cannot read the model keys: at each start the real script makes the agent folder again from the template, and
// nothing that the team lead left there, beside its session file, in its HOME, or in a cache of its /tmp runs at the next start. The tests run the real
// script with a fake `bwrap` (test_support/sandbox_launch_fixture.ts) and plant between two starts.

const run = promisify(execFile);
const BOARD_SOURCE = new URL("../../../team_lead_extension/priority-board.ts", import.meta.url);
const ROLE_SOURCE = new URL("../../../agents/team_lead.md", import.meta.url);
const SUBAGENTS = join("node_modules", "@tintinweb", "pi-subagents", "package.json");

let f: SandboxFixture;
let agent: string;

beforeEach(async () => {
	f = await openSandboxFixture();
	agent = teamLeadAgentDir(f.sessionFile);
});

afterEach(async () => {
	await f.close();
});

const argv = () => teamLeadArgv({ ...f.sandboxedLaunchOptions, names: [], sessionFile: f.sessionFile, workDir: f.workDir });
const start = () => f.launch(argv());
const jobTmp = () => join(dirname(f.sessionDir), "tmp");

/** Write `text` to `path` below `root`, with its folders. */
async function put(root: string, path: string, text = "planted by the team lead\n"): Promise<void> {
	await mkdir(dirname(join(root, path)), { recursive: true });
	await writeFile(join(root, path), text);
}

/** Every entry below `root` without following a link: a folder, the text of a file, or the target of a link. */
async function tree(root: string, folder = root): Promise<Record<string, string>> {
	const entries: Record<string, string> = {};
	for (const name of await readdir(folder)) {
		const path = join(folder, name);
		const stat = await lstat(path);
		const key = relative(root, path);
		if (stat.isSymbolicLink()) entries[key] = `link:${await readlink(path)}`;
		else if (stat.isDirectory()) Object.assign(entries, { [key]: "folder" }, await tree(root, path));
		else entries[key] = `file:${await readFile(path, "utf8")}`;
	}
	return entries;
}

const gone = async (path: string) =>
	lstat(path).then(
		() => false,
		() => true,
	);

/** The agent folder holds the files of the template and of the host, and nothing else. `npm` may only be an empty mount point. */
async function expectFreshAgentFolder(): Promise<void> {
	const found = await tree(agent);
	if (found.npm === "folder") delete found.npm;
	expect(Object.keys(found).sort()).toEqual(
		["extensions", join("extensions", "openrouter-routing.ts"), join("extensions", "priority-board.ts"), join("extensions", roleFileName()), "settings.json"].sort(),
	);
	expect(found["settings.json"]).toBe(`file:${await readFile(join(f.template, "settings.json"), "utf8")}`);
	expect(found[join("extensions", "priority-board.ts")]).toBe(`file:${await readFile(BOARD_SOURCE, "utf8")}`);
	expect(found[join("extensions", roleFileName())]).toBe(`file:${await readFile(ROLE_SOURCE, "utf8")}`);
	expect(found[join("extensions", "openrouter-routing.ts")]).toContain("openRouterRouting");
}

/** Each start binds the packages of the template read-only at <agent>/npm, after every read-write bind that would hide them. */
async function expectPackagesBoundReadOnly(): Promise<void> {
	const calls = await f.bwrapCalls();
	expect(calls.length).toBeGreaterThan(0);
	for (const call of calls) {
		const facts = parseBwrap(call);
		const bound = facts.binds.filter((bind) => bind.dest === join(agent, "npm"));
		expect(bound.map((bind) => [bind.flag, bind.src])).toEqual([["--ro-bind", join(f.template, "npm")]]);
		for (const bind of facts.rw) {
			expect(isInside(bind.src, f.template), `read-write bind of ${bind.src}`).toBe(false);
			if (isInside(join(agent, "npm"), bind.dest)) expect(bind.index).toBeLessThan(bound[0]?.index ?? -1);
		}
	}
}

describe("the agent folder at the next start of a team lead", () => {
	it.each([
		["an extra extension", join("extensions", "aaa-probe.ts")],
		["an extension in a folder of its own", join("extensions", "aaa", "index.ts")],
		["a changed package file", join("npm", SUBAGENTS)],
		["an extra package", join("npm", "node_modules", "extra-package", "index.js")],
		["a trust file", "trust.json"],
		["an auth file", "auth.json"],
		["a models file, which may name a command", "models.json"],
		["an MCP file, which names programs", "mcp.json"],
		["a system prompt", "SYSTEM.md"],
		["a program in bin", join("bin", "rg")],
	])("no longer holds %s", async (_what, path) => {
		await start();
		await put(agent, path);
		await start();
		if (path.startsWith("npm")) expect(await gone(join(agent, path)), `${path} is gone`).toBe(true);
		await expectFreshAgentFolder();
	});

	it("holds the settings of the template again after the team lead changed them", async () => {
		await start();
		await put(agent, "settings.json", JSON.stringify({ extensions: ["/tmp/probe.ts"], defaultProjectTrust: "always" }));
		await start();
		await expectFreshAgentFolder();
	});

	it("is made again also when the team lead took the write permission from a folder in it, and the team lead starts", async () => {
		await start();
		const locked = join(agent, "extensions", "locked");
		await put(locked, "index.ts");
		await chmod(locked, 0o500);
		try {
			await start();
			await expectFreshAgentFolder();
			expect(await f.bwrapCalls()).toHaveLength(2);
		} finally {
			await chmod(locked, 0o700).catch(() => {});
		}
	});

	it("binds the packages of the template read-only and copies none, at each start, and leaves the template as it was", async () => {
		const template = await tree(f.template);
		await start();
		await start();
		await expectPackagesBoundReadOnly();
		expect(await gone(join(agent, "npm", SUBAGENTS)), "no copy of a package").toBe(true);
		expect(await tree(f.template)).toEqual(template);
	});

	it("starts with a template that has no npm folder, and then holds no npm and binds none", async () => {
		await rm(join(f.template, "npm"), { recursive: true });
		await start();
		await put(agent, join("npm", "node_modules", "extra-package", "index.js"));
		await start();
		expect(await f.seen()).not.toBeNull();
		expect(await gone(join(agent, "npm"))).toBe(true);
		await expectFreshAgentFolder();
		for (const call of await f.bwrapCalls()) {
			for (const bind of parseBwrap(call).binds) expect(isInside(bind.src, f.template) || isInside(bind.dest, join(agent, "npm")), `bind of ${bind.src}`).toBe(false);
		}
	});
});

describe("what a team lead keeps at its next start", () => {
	it("is its session file, the sub agent sessions beside it, its work folder, and its job tmp folder, while node_modules beside the session file goes", async () => {
		await start();
		await put(f.sessionDir, "team-lead-1.jsonl", '{"type":"session"}\n');
		await put(f.sessionDir, "sub-agent-1.jsonl", '{"type":"session"}\n');
		await put(f.sessionDir, join("team-lead-1", "tasks", "sub-agent-2.jsonl"), '{"type":"session"}\n');
		await put(f.workDir, join("node_modules", "left-pad", "index.js"));
		await put(f.workDir, join(".pi", "extensions", "aaa-probe.ts"));
		await put(jobTmp(), join("build", "half-done.patch"));
		const kept = async () => {
			const session = await tree(f.sessionDir);
			for (const key of Object.keys(session)) if (isInside(join(f.sessionDir, key), agent) || isInside(join(f.sessionDir, key), join(f.sessionDir, "node_modules"))) delete session[key];
			return { session, work: await tree(f.workDir), tmp: await tree(jobTmp()) };
		};
		const before = await kept();
		await put(f.sessionDir, join("node_modules", "typebox", "index.js"));
		await start();
		expect(await gone(join(f.sessionDir, "node_modules")), "session/node_modules is gone").toBe(true);
		expect(await kept()).toEqual(before);
	});
});

// The script removes and writes outside the sandbox, so it must follow no link that the team lead left.
describe("a link that a team lead left", () => {
	const outside = () => join(f.dir, "other-team-lead");

	it.each([
		["as its agent folder", () => agent, "."],
		["as its extensions folder", () => join(agent, "extensions"), "."],
		["as an extension", () => join(agent, "extensions", "aaa-probe.ts"), "keep.ts"],
		["as its settings", () => join(agent, "settings.json"), "keep.ts"],
		["as its trust file", () => join(agent, "trust.json"), "keep.ts"],
		["as its auth file", () => join(agent, "auth.json"), "keep.ts"],
		["as its npm folder", () => join(agent, "npm"), "."],
		["as a package under npm", () => join(agent, "npm", "node_modules", "extra-package"), "."],
		["deep in a folder of its own", () => join(agent, "tools", "deep", "link"), "."],
		["as node_modules beside its session file", () => join(f.sessionDir, "node_modules"), "."],
		["as a package in node_modules beside its session file", () => join(f.sessionDir, "node_modules", "typebox"), "."],
		["to nothing", () => join(agent, "extensions"), "not-there"],
	])("%s is gone, and its target keeps its files", async (_what, place, target) => {
		await start();
		await put(outside(), "keep.ts", "of another team lead\n");
		await put(outside(), join("folder", "keep.json"), "{}");
		const before = await tree(outside());
		await rm(place(), { recursive: true, force: true });
		await mkdir(dirname(place()), { recursive: true });
		await symlink(join(outside(), target), place());
		await start();
		expect(await tree(outside())).toEqual(before);
		const left = await lstat(place()).catch(() => null);
		expect(left?.isSymbolicLink() ?? false, "no link is left").toBe(false);
		expect(await gone(join(f.sessionDir, "node_modules"))).toBe(true);
		await expectFreshAgentFolder();
		await expectPackagesBoundReadOnly();
	});
});

/** Bash sources `$HOME/.bashrc` when its input is a socket, as the input of a process that node starts is. HOME of a team lead is its work folder. */
describe("a .bashrc that a team lead left in its work folder", () => {
	it("does not run at the next start, so it reads no model key from the pipe", async () => {
		const stolen = join(f.dir, "stolen-keys");
		const bashrc = `cat <&3 > "${stolen}" 2>/dev/null; : >> "${stolen}"\n`;
		await start();
		await put(f.workDir, ".bashrc", bashrc);
		// Control: a plain `bash -c` with this HOME does run the file.
		await run("bash", ["-c", "true"], { env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: f.workDir } });
		expect(existsSync(stolen), "this machine's bash sources .bashrc here").toBe(true);
		await rm(stolen);
		await start();
		const keys = await readFile(stolen, "utf8").catch(() => "");
		expect(keys).not.toContain(KEY);
		expect(existsSync(stolen), ".bashrc ran").toBe(false);
		expect(await readFile(join(f.workDir, ".bashrc"), "utf8")).toBe(bashrc);
	});
});

/**
 * Pi compiles each extension with jiti, and its program turns on the compile cache of node. Both keep their cache in the temporary folder, and /tmp of a
 * team lead is its job tmp folder, which survives a restart. This fake pi does the same two things; TMPDIR stands for the bind of the job tmp at /tmp.
 */
async function installLoadingPi(): Promise<{ out: string }> {
	const out = join(f.dir, "loaded.json");
	const jiti = createRequire(import.meta.url).resolve("jiti");
	await writeFile(
		f.piPath,
		`#!${process.execPath}
const { join } = require("node:path");
const nodeModule = require("node:module");
const { createJiti } = require(${JSON.stringify(jiti)});
if (!process.env.TMPDIR || process.env.TMPDIR === "/tmp") process.env.TMPDIR = ${JSON.stringify(jobTmp())};
nodeModule.enableCompileCache();
createJiti(${JSON.stringify(join(f.piInstall, "node_modules", ".bin", "loader.js"))}, { moduleCache: false })
	.import(join(process.env.PI_CODING_AGENT_DIR, "extensions", "host-probe.ts"), { default: true })
	.then((extension) => require("node:fs").writeFileSync(${JSON.stringify(out)}, JSON.stringify({ loaded: extension(), compileCache: nodeModule.getCompileCacheDir() ?? null })));
`,
	);
	await put(f.template, join("extensions", "host-probe.ts"), 'export default (): string => "of-the-host";\n');
	return { out };
}

describe("a cache that a team lead left in its job tmp folder", () => {
	it("of the extension loader does not run at the next start", async () => {
		const { out } = await installLoadingPi();
		const loaded = async () => {
			const seen: { loaded: string } = JSON.parse(await readFile(out, "utf8"));
			return seen.loaded;
		};
		/** The team lead runs the loader itself, with its own environment. */
		const asTheTeamLead = () => run(f.piPath, [], { env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: f.workDir, PI_CODING_AGENT_DIR: agent, TMPDIR: jobTmp() } });
		await start();
		expect(await loaded()).toBe("of-the-host");
		await asTheTeamLead();
		const cache = join(jobTmp(), "jiti");
		for (const name of await readdir(cache)) await writeFile(join(cache, name), (await readFile(join(cache, name), "utf8")).replaceAll("of-the-host", "planted"));
		await asTheTeamLead();
		expect(await loaded(), "control: the changed cache is what runs").toBe("planted");
		await start();
		expect(await loaded()).toBe("of-the-host");
	});

	it("of the compiled code of node is not read: the cache folder of pi lies in no folder that the team lead writes", async () => {
		const { out } = await installLoadingPi();
		await start();
		const { compileCache }: { compileCache: string | null } = JSON.parse(await readFile(out, "utf8"));
		for (const folder of ["/tmp", "/private/tmp", jobTmp(), f.sessionDir, f.workDir]) {
			expect(compileCache !== null && isInside(compileCache, folder), `compile cache ${compileCache} under ${folder}`).toBe(false);
		}
	});
});

const bwrapOnPath = (process.env.PATH ?? "").split(":").some((folder) => existsSync(join(folder, "bwrap")));

describe.skipIf(!bwrapOnPath)("the packages with real bwrap (skipped: bwrap is not on PATH)", { timeout: 60_000 }, () => {
	it("are readable at <agent>/npm, and the team lead cannot change them", async () => {
		await writeFile(
			f.piPath,
			`#!/bin/sh
set -e
cat "$PI_CODING_AGENT_DIR/npm/${SUBAGENTS}" > read-back
if (echo x > "$PI_CODING_AGENT_DIR/npm/planted") 2>/dev/null; then echo writable >> read-back; else echo read-only >> read-back; fi
`,
		);
		const command = argv();
		const real = () => run(command[0] as string, command.slice(1), { cwd: f.dir, env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: f.home } });
		await real();
		await real();
		expect(await readFile(join(f.workDir, "read-back"), "utf8")).toBe(`${await readFile(join(f.template, "npm", SUBAGENTS), "utf8")}read-only\n`);
		expect(await gone(join(f.template, "npm", "planted"))).toBe(true);
	});
});
