import { execFile, spawn, type ChildProcessByStdio } from "node:child_process";
import { once } from "node:events";
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Slice 38: `--socket <absolute path>` serves the web page on a Unix socket of mode 600 and opens no TCP port, so that a team lead that shares the
// loopback of the machine cannot take the port and read the token of the page. The host has no team lead here, so nothing reaches the network.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");
const TOKEN = "socket-token-4d1f9a";

type Host = ChildProcessByStdio<null, Readable, Readable>;

let dir: string;
let socket: string;
const children: Host[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-sock-"));
	// Short: macOS refuses a socket path of more than 103 bytes.
	socket = join(dir, "w.sock");
});

afterEach(async () => {
	for (const child of children.splice(0)) await kill(child);
	await rm(dir, { recursive: true, force: true });
});

async function kill(child: Host): Promise<void> {
	if (child.exitCode !== null || child.signalCode !== null) return;
	const exited = once(child, "exit");
	child.kill("SIGKILL");
	await exited;
}

/** `env` sets WEB_PAGE_TOKEN; with `{}` it is not set. */
function spawnEntry(args: string[], timeout?: number, env: Record<string, string> = { WEB_PAGE_TOKEN: TOKEN }, store = "store.sqlite"): { child: Host; output(): string } {
	const { WEB_PAGE_TOKEN: _drop, ...inherited } = process.env;
	const child = spawn(process.execPath, [SCRIPT, "--store", join(dir, store), ...args], {
		cwd: dir,
		env: { ...inherited, OPENROUTER_API_KEY: "placeholder-key", ...env },
		stdio: ["ignore", "pipe", "pipe"],
		timeout,
		killSignal: "SIGKILL",
	});
	children.push(child);
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
	child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
	return { child, output: () => output };
}

/** Start the entry and wait for the first full line of its output that holds `marker`. */
async function startEntry(args: string[], marker: string): Promise<{ child: Host; line: string; output(): string }> {
	const { child, output } = spawnEntry(args);
	const { promise, resolve } = Promise.withResolvers<string>();
	const look = () => {
		const found = output().split("\n").slice(0, -1).find((text) => text.includes(marker));
		if (found !== undefined) resolve(found);
	};
	child.stdout.on("data", look);
	child.stderr.on("data", look);
	child.once("close", () => resolve(""));
	const line = await promise;
	expect(line, `the entry prints a line with ${marker}:\n${output()}`).toContain(marker);
	return { child, line, output };
}

/** Run an entry that must refuse to start: it must exit by itself. */
async function refusedEntry(args: string[], env?: Record<string, string>, store?: string): Promise<{ code: number | null; output: string }> {
	// The spawn timeout kills a host that goes on to serve, so that it fails on its exit code.
	const { child, output } = spawnEntry(args, 20_000, env, store);
	const [code] = await once(child, "close");
	expect(output()).not.toMatch(/unknown option/i);
	expect(output()).not.toContain(TOKEN);
	return { code, output: output() };
}

function overSocket(path: string, options: { token?: string; method?: string; body?: string } = {}): Promise<{ status: number; body: string }> {
	const headers = options.token === undefined ? {} : { authorization: `Bearer ${options.token}` };
	const { promise, resolve, reject } = Promise.withResolvers<{ status: number; body: string }>();
	request({ socketPath: socket, path, method: options.method ?? "GET", headers }, (res) => {
		let body = "";
		res.on("data", (chunk: Buffer) => (body += chunk.toString()));
		res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
	})
		.on("error", reject)
		.end(options.body);
	return promise;
}

/** The addresses on which the process `pid` listens with TCP. lsof exits with 1 when there is none. */
async function tcpListeners(pid: number | undefined): Promise<string[]> {
	try {
		const { stdout } = await promisify(execFile)("lsof", ["-nP", "-a", "-p", String(pid), "-iTCP", "-sTCP:LISTEN", "-Fn"]);
		return stdout.split("\n").filter((line) => line.startsWith("n"));
	} catch (error) {
		if (error instanceof Error && "code" in error && error.code === 1) return [];
		throw error;
	}
}

describe("web_page_host.ts --socket", { timeout: 60_000 }, () => {
	it("serves the page on a socket of mode 600, and names the socket and not the token in its output", async () => {
		const started = await startEntry(["--socket", socket], socket);
		const file = await lstat(socket);
		expect(file.isSocket()).toBe(true);
		expect(file.mode & 0o777).toBe(0o600);
		expect(started.output()).not.toContain(TOKEN);
		expect(started.output()).not.toContain("#token=");
		const page = await overSocket("/");
		expect(page.status).toBe(200);
		expect(page.body).not.toContain(TOKEN);
	});

	it("needs the Bearer token for the API over the socket", async () => {
		await startEntry(["--socket", socket], socket);
		const state = await overSocket("/api/state", { token: TOKEN });
		expect(state.status).toBe(200);
		expect(JSON.parse(state.body)).toMatchObject({ teamLeads: [] });
		expect((await overSocket("/api/state")).status).toBe(401);
		expect((await overSocket("/api/state", { token: "another-token" })).status).toBe(401);
		expect((await overSocket("/api/item", { method: "POST", body: JSON.stringify({ actionHash: "a", decision: "allow" }) })).status).toBe(401);
	});

	it("opens no TCP port, where a host with --port opens one", async () => {
		const tcp = await startEntry(["--port", "0"], "#token=");
		const port = /:(\d+)\/#token=/.exec(tcp.line)?.[1];
		expect(await tcpListeners(tcp.child.pid)).toEqual([`n127.0.0.1:${port}`]);
		await kill(tcp.child);
		const onSocket = await startEntry(["--socket", socket], socket);
		expect((await overSocket("/api/state", { token: TOKEN })).status).toBe(200);
		expect(await tcpListeners(onSocket.child.pid)).toEqual([]);
	});

	it("replaces the socket file that a killed host left, and serves on the same path", async () => {
		const first = await startEntry(["--socket", socket], socket);
		await kill(first.child);
		expect((await lstat(socket)).isSocket(), "SIGKILL leaves the socket file").toBe(true);
		await startEntry(["--socket", socket], socket);
		expect((await overSocket("/api/state", { token: TOKEN })).status).toBe(200);
		expect((await lstat(socket)).mode & 0o777).toBe(0o600);
	});

	it("does not start on a socket that a live host serves, and leaves that host serving", async () => {
		await startEntry(["--socket", socket], socket);
		const { code, output } = await refusedEntry(["--socket", socket], undefined, "second.sqlite");
		expect(code).toBe(1);
		expect(output).toContain(socket);
		expect((await overSocket("/api/state", { token: TOKEN })).status).toBe(200);
	});

	it.each([
		["not set", {}],
		["empty", { WEB_PAGE_TOKEN: "" }],
	])("refuses --socket when WEB_PAGE_TOKEN is %s: the host prints no token, so nobody could open the page", async (_state, env) => {
		const { code, output } = await refusedEntry(["--socket", socket], env);
		expect(code).toBe(1);
		expect(output).toContain("WEB_PAGE_TOKEN");
		await expect(lstat(socket)).rejects.toThrow("ENOENT");
	});

	it.each([
		["a file", () => writeFile(socket, "keep me"), () => readFile(socket, "utf8")],
		["a folder", () => mkdir(socket).then(() => writeFile(join(socket, "kept"), "keep me")), () => readFile(join(socket, "kept"), "utf8")],
		["a link to a file", () => writeFile(join(dir, "target"), "keep me").then(() => symlink(join(dir, "target"), socket)), async () => ((await lstat(socket)).isSymbolicLink() ? readFile(socket, "utf8") : "the link is gone")],
	])("does not start, and removes nothing, when the path is %s", async (_kind, put, content) => {
		await put();
		const { code, output } = await refusedEntry(["--socket", socket]);
		expect(code).toBe(1);
		expect(output).toContain(socket);
		expect(await content()).toBe("keep me");
	});

	it("refuses --socket together with --port", async () => {
		const { code, output } = await refusedEntry(["--socket", socket, "--port", "0"]);
		expect(code).toBe(1);
		expect(output).toMatch(/--socket[^\n]*--port|--port[^\n]*--socket/);
		await expect(lstat(socket)).rejects.toThrow("ENOENT");
	});

	it("refuses --socket that is not an absolute path", async () => {
		const { code, output } = await refusedEntry(["--socket", "w.sock"]);
		expect(code).toBe(1);
		expect(output).toMatch(/--socket[^\n]*absolute/);
		await expect(lstat(socket)).rejects.toThrow("ENOENT");
	});
});
