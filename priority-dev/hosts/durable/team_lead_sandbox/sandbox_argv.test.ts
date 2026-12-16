import { describe, expect, it } from "vitest";
import { isInside, parseBwrap, SYSTEM_FOLDERS } from "../test_support/bwrap_argv.ts";
import { loadSandboxArgv } from "../test_support/team_lead_sandbox_modules.ts";

// Slice 26, A team lead with every tool in its own folder: sandboxArgv. The tests read the argv as bubblewrap would, and check what it lets the team lead see and write.
// No program starts.

const JOB = "/teamspace/studios/this_studio/priority-dev-vision/jobs/team-lead-1";
const WORK = `${JOB}/work`;
const SESSION = `${JOB}/session`;
const AGENT = `${SESSION}/team-lead-1.agent`;
const NVM = "/home/lightning/.nvm";
const PI_INSTALL = "/home/lightning/priority-dev-vision/pi-cli";
const INNER = ["bash", "-c", '. "$1/nvm.sh"; shift; exec "$@"', "inner", NVM, "pi", "--mode", "rpc"];

const input = () => ({ workDir: WORK, sessionDir: SESSION, agentDir: AGENT, readOnly: [NVM, PI_INSTALL], inner: INNER });

async function facts(o = input()) {
	const argv = (await loadSandboxArgv())(o);
	expect(argv[0]).toBe("bwrap");
	return { argv, ...parseBwrap(argv.slice(1)) };
}

describe("sandboxArgv", () => {
	it("is a bwrap command that ends with the inner command, and every word is one argument", async () => {
		const { argv, inner } = await facts();
		expect(inner).toEqual(INNER);
		expect(argv.slice(-INNER.length)).toEqual(INNER);
	});

	it("binds the work folder and the session folder read-write, each to the same path", async () => {
		const { rw } = await facts();
		for (const folder of [WORK, SESSION]) expect(rw.filter((bind) => bind.src === folder && bind.dest === folder && bind.flag === "--bind")).toHaveLength(1);
	});

	it("binds nothing else read-write, and the agent folder sits inside a read-write bind", async () => {
		const { rw } = await facts();
		for (const bind of rw) expect([WORK, SESSION, AGENT], `read-write bind ${bind.src}`).toContain(bind.src);
		expect(rw.some((bind) => isInside(AGENT, bind.src))).toBe(true);
	});

	it("binds the system folders and each read-only path read-only, never read-write", async () => {
		const { ro, rw } = await facts();
		const sources = ro.map((bind) => bind.src);
		for (const folder of ["/usr", "/bin", "/lib", "/etc", NVM, PI_INSTALL]) expect(sources, `${folder} is bound read-only`).toContain(folder);
		for (const bind of ro) expect(bind.dest).toBe(bind.src);
		for (const path of [NVM, PI_INSTALL]) expect(rw.map((bind) => bind.src)).not.toContain(path);
	});

	it("binds no other folder: no root, no home folder, no vault, no .env, and no folder above the work folder", async () => {
		const { binds } = await facts();
		const allowed = new Set([...SYSTEM_FOLDERS, NVM, PI_INSTALL, WORK, SESSION, AGENT]);
		for (const bind of binds) expect(allowed.has(bind.src), `bind of ${bind.src}`).toBe(true);
		const sources = binds.map((bind) => bind.src);
		for (const path of ["/", "/home", "/home/lightning", "/home/lightning/vault", "/home/lightning/priority-dev-vision", "/teamspace", JOB]) expect(sources).not.toContain(path);
	});

	it("binds only the paths that it is given: another set of paths gives another set of binds", async () => {
		const other = { workDir: "/jobs/b/work", sessionDir: "/jobs/b/session", agentDir: "/jobs/b/session/b.agent", readOnly: ["/opt/node"], inner: ["true"] };
		const { binds } = await facts(other);
		const allowed = new Set([...SYSTEM_FOLDERS, "/opt/node", other.workDir, other.sessionDir, other.agentDir]);
		for (const bind of binds) expect(allowed.has(bind.src), `bind of ${bind.src}`).toBe(true);
		expect(binds.map((bind) => bind.src)).not.toContain(NVM);
		expect(binds.map((bind) => bind.src)).not.toContain(WORK);
	});

	it("remounts the root read-only after the last bind, so that a write outside the binds fails", async () => {
		const { binds, remountRo } = await facts();
		expect(remountRo.map((remount) => remount.path)).toEqual(["/"]);
		const last = Math.max(...binds.map((bind) => bind.index));
		expect(remountRo[0]?.index).toBeGreaterThan(last);
	});

	it("mounts /proc, /dev, and a fresh /tmp", async () => {
		const { argv, tmpfs } = await facts();
		expect(tmpfs).toContain("/tmp");
		expect(argv.join("\0")).toContain("--proc\0/proc");
		expect(argv.join("\0")).toContain("--dev\0/dev");
	});

	it("sets HOME to the work folder and PI_CODING_AGENT_DIR to the agent folder, and starts in the work folder", async () => {
		const { setenv, chdir } = await facts();
		expect(setenv.HOME).toBe(WORK);
		expect(setenv.PI_CODING_AGENT_DIR).toBe(AGENT);
		expect(chdir).toBe(WORK);
	});

	it("sets no variable that holds a value other than those two", async () => {
		const { setenv } = await facts();
		expect(Object.keys(setenv).sort()).toEqual(["HOME", "PI_CODING_AGENT_DIR"]);
	});

	it("ends the sandbox with its parent and gives it its own process folder", async () => {
		const { flags } = await facts();
		expect(flags).toContain("--unshare-pid");
		expect(flags).toContain("--die-with-parent");
	});

	it("keeps the environment and the network: no --clearenv, no --unshare-net, no --unshare-all", async () => {
		const { flags } = await facts();
		for (const flag of ["--clearenv", "--unshare-net", "--unshare-all"]) expect(flags).not.toContain(flag);
	});

	it("keeps a path with a space or a quote as one argument", async () => {
		const work = "/jobs/it's a job/work";
		const { rw } = await facts({ ...input(), workDir: work });
		expect(rw.map((bind) => bind.src)).toContain(work);
	});
});
