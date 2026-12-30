// Slice 10, E2: the one read of a session file. A team lead writes its session folder, so its session file may be a link to a file of the
// host, or a pipe, or it may change between a check and the read.
//
// Contract:
//   readSessionFile(ports, file) gives the text of a regular file. A link, a pipe, or a missing file rejects, and no text of a target is in
//   the result or in the error. It reads with `dd if=<file> iflag=nofollow,nonblock bs=1M status=none`.
//   readSessionFrom(ports, file, known) gives the new lines, which leave the machine compressed. A broken stream rejects.
//   copyForReader(ports, file, hostDir) puts that text into a file under `hostDir`, which it makes, and gives its path. It refuses the same
//   files, and then nothing under `hostDir` holds text of a target.
import { spawn, spawnSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { appendFile, mkdir, open } from "node:fs/promises";
import { join, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { exportOf } from "../test_support/host_modules.ts";
import { linkedSession, SECRET, sessionWith } from "../test_support/linked_session.ts";
import { HAS_GNU_DD, realPort, writeProgram } from "../test_support/real_machine.ts";

type Read = (ports: ProcessPort, file: string) => Promise<string>;
type From = (ports: ProcessPort, file: string) => Promise<{ text: string }>;
const loadFrom = () => exportOf<From>("../stop_delivery/session_read.ts", "readSessionFrom");
type Copy = (ports: ProcessPort, file: string, hostDir: string) => Promise<string>;
const loadRead = () => exportOf<Read>("../stop_delivery/session_read.ts", "readSessionFile");
const loadCopy = () => exportOf<Copy>("../stop_delivery/session_read.ts", "copyForReader");

/** The message of the rejection. A read that gives a text instead fails the test with that text. */
const refusal = (read: Promise<string>) =>
	read.then(
		(value) => expect.fail(`read ${JSON.stringify(value.slice(0, 200))} and did not reject`),
		(error: unknown) => String(error),
	);

const textsUnder = (dir: string): string =>
	readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"))
		.join("\n");

describe.skipIf(!HAS_GNU_DD)("readSessionFile", { timeout: 20_000 }, () => {
	it("gives the whole text of a regular file, with every byte", async () => {
		const long = `Ünïcödé 日本語 ${"x".repeat(300_000)} END`;
		const s = await linkedSession(long);
		expect(await (await loadRead())(realPort().port, s.file)).toBe(sessionWith(long));
	});

	it.each([
		["a file of the host", "secret"],
		["a folder of the host", "folder"],
		["a path that is not there", "dangling"],
	] as const)("rejects a link to %s, with no text of the target", async (_name, kind) => {
		const s = await linkedSession();
		await s.link(kind === "secret" ? s.secret : kind === "folder" ? join(s.dir, "host") : join(s.dir, "none"));
		expect(await refusal((await loadRead())(realPort().port, s.file))).not.toContain(SECRET);
	});

	it("rejects a pipe with no writer, and does not wait on it", async () => {
		const s = await linkedSession();
		await s.pipe();
		const machine = realPort();
		await refusal((await loadRead())(machine.port, s.file));
		expect(machine.timedOut).toEqual([]);
	});

	it("rejects a file that is not there", async () => {
		const s = await linkedSession();
		await refusal((await loadRead())(realPort().port, join(s.dir, "none.jsonl")));
	});

	it("gives no text of a target when the file turns into a link after a first program ran", async () => {
		const s = await linkedSession();
		const read = await loadRead();
		let runs = 0;
		const machine = realPort({
			before: () => {
				if (++runs !== 2) return;
				rmSync(s.file);
				symlinkSync(s.secret, s.file);
			},
		});
		const got = await read(machine.port, s.file).catch(String);
		expect(got).not.toContain(SECRET);
	});

	it("gives no text of a target when the file turns into a link between a check and the open of one program", async () => {
		const s = await linkedSession();
		const read = await loadRead();
		// Each program that could read the file first swaps it for a link, and then runs as the real program.
		const bin = join(s.dir, "swap-bin");
		await mkdir(bin);
		const { path } = realPort();
		for (const program of ["dd", "cat", "head", "cp"]) {
			writeProgram(join(bin, program), `PATH='${path}'\nln -sfn '${s.secret}' '${s.file}'\nexec ${program} "$@"`);
		}
		const got = await read(realPort({ bin: [bin] }).port, s.file).catch(String);
		expect(got).not.toContain(SECRET);
	});
});

describe.skipIf(!HAS_GNU_DD)("copyForReader", { timeout: 20_000 }, () => {
	const scene = async (text?: string) => {
		const s = await linkedSession(text);
		const hostDir = join(s.jobsRoot, ".host", "lead");
		const machine = realPort();
		const copy = await loadCopy();
		return { ...s, hostDir, machine, copy: () => copy(machine.port, s.file, hostDir) };
	};

	it("makes the host folder and gives the path of a regular file in it, with the whole text", async () => {
		const s = await scene();
		const copy = await s.copy();
		expect(realpathSync(copy).startsWith(`${realpathSync(s.hostDir)}${sep}`), copy).toBe(true);
		expect(lstatSync(copy).isFile()).toBe(true);
		expect(readFileSync(copy, "utf8")).toBe(sessionWith("Done with the reader."));
	});

	it("keeps its text when the team lead writes more, or puts a link in place of the session file", async () => {
		const s = await scene();
		const copy = await s.copy();
		await appendFile(s.file, "more\n");
		expect(readFileSync(copy, "utf8")).toBe(sessionWith("Done with the reader."));
		await s.link();
		expect(readFileSync(copy, "utf8")).toBe(sessionWith("Done with the reader."));
	});

	it("does not change the text under a run that still reads an earlier copy", async () => {
		const s = await scene("first");
		const earlier = await open(await s.copy(), "r");
		await s.write(sessionWith("second, and longer than the first"));
		const later = await s.copy();
		expect(readFileSync(later, "utf8")).toContain("second, and longer");
		expect(await earlier.readFile("utf8")).toBe(sessionWith("first"));
		await earlier.close();
	});

	it.each(["link", "pipe"] as const)("rejects a %s, and leaves no text of a target in the host folder", async (kind) => {
		const s = await scene();
		await mkdir(s.hostDir, { recursive: true });
		await s[kind]();
		expect(await refusal(s.copy())).not.toContain(SECRET);
		expect(textsUnder(s.hostDir)).not.toContain(SECRET);
		expect(s.machine.timedOut).toEqual([]);
	});
});

describe.skipIf(!HAS_GNU_DD)("the bytes of a safe read", { timeout: 30_000 }, () => {
	const long = `Ünïcödé 日本語 ${"x".repeat(5_000_000)} END`;
	const fromText = async (ports: ProcessPort, file: string) => (await (await loadFrom())(ports, file)).text;

	it("gives a file of many blocks whole, also as the new lines", async () => {
		const s = await linkedSession(long);
		expect(await (await loadRead())(realPort().port, s.file)).toBe(sessionWith(long));
		expect(await fromText(realPort().port, s.file)).toBe(sessionWith(long));
	});

	it("gives no part of a pipe whose writer is slow", async () => {
		const s = await linkedSession();
		await s.pipe();
		const writer = spawn("sh", ["-c", 'exec > "$1"; printf "first\\n"; sleep 2; printf "second\\n"', "sh", s.file]);
		const got = await (await loadRead())(realPort().port, s.file).then((text) => text, () => "rejected");
		writer.kill();
		expect(["rejected", "first\nsecond\n"]).toContain(got);
	});

	it.each(["link", "pipe"] as const)("gives no new lines of a %s", async (kind) => {
		const s = await linkedSession();
		await s[kind]();
		const machine = realPort();
		expect(await refusal(fromText(machine.port, s.file))).not.toContain(SECRET);
		expect(machine.timedOut).toEqual([]);
	});

	it.each([
		["cut short", (out: string) => out.slice(0, -40)],
		["not a stream", (out: string) => `${out.split("\n")[0]}\ntext in place of a stream`],
		["empty", (out: string) => `${out.split("\n")[0]}\n`],
		["a whole stream of less text", (out: string) => `${out.split("\n")[0]}\n${gzipSync("half").toString("base64")}`],
		["a stream that expands without end", (out: string) => `${out.split("\n")[0]}\n${gzipSync(Buffer.alloc(20_000_000)).toString("base64")}`],
	])("rejects a stream that is %s", async (name, broken) => {
		const s = await linkedSession();
		const { port } = realPort();
		const ports: ProcessPort = {
			async run(argv, options) {
				const ran = await port.run(argv, options);
				return { ...ran, stdout: broken(ran.stdout) };
			},
		};
		expect(await refusal(fromText(ports, s.file))).toContain(name.includes("without end") ? "larger than" : "broken stream");
	});

	it("rejects when the compressor of the machine fails", async () => {
		const s = await linkedSession();
		const bin = join(s.dir, "bad-bin");
		await mkdir(bin);
		const gzip = spawnSync("sh", ["-c", "command -v gzip"], { encoding: "utf8" }).stdout.trim();
		writeProgram(join(bin, "gzip"), `head -c 10 | ${gzip} -1; exit 1`);
		await refusal(fromText(realPort({ bin: [bin] }).port, s.file));
	});

	it("refuses a length over the cap", async () => {
		const ports: ProcessPort = { run: async () => ({ exitCode: 0, stdout: `200000000 0 1 1\n${gzipSync("x").toString("base64")}`, stderr: "" }) };
		expect(await refusal(fromText(ports, "any"))).toContain("more than");
	});
});
