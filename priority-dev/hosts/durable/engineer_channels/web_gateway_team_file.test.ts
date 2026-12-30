import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { format } from "node:util";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseAllDocuments } from "yaml";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { steeringModel } from "../test_support/steering_model.ts";
import { teamFileMachine } from "../test_support/team_file_scene.ts";
import { context, textsOf } from "../test_support/transcript_reader.ts";
import { loadServeWebPage, type WebGateway } from "../test_support/web_channel_modules.ts";

// openrig-borrowings slices 30 and 31, `POST /api/team-file` and `POST /api/team-file/confirm`. The gateway runs on a real node:http server in front of the
// oversight host, with a fake route, a fake process port, and the scripted model. Loading a file starts nothing and admits no input.

const TOKEN = "gateway-token-8d41e6c0a9";
const MAX_BYTES = 65_536;
const GOOD = "version: 1\nname: fix-one-test\ngoal: Fix the failing test and show the test output.\n";
const BAD = `${GOOD}policy: zq9-hidden-value-4471\n`;
const MARK = "Zq9hidden4471";
// A real wait: a test that shows that nothing starts has no event to wait for.

/** `text` with a comment line that makes it `bytes` long in UTF-8. `fill` is the character of the comment. */
function paddedTo(text: string, bytes: number, fill = "x"): string {
	const room = bytes - Buffer.byteLength(`${text}#\n`);
	const width = Buffer.byteLength(fill);
	return `${text}#${fill.repeat(Math.floor(room / width))}${"x".repeat(room % width)}\n`;
}

let dir: string;
let storeFile: string;
const harnesses: Harness[] = [];
const gateways: WebGateway[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "team-file-gateway-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const harness of harnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function openGateway() {
	const startOversightHost = await loadStartOversightHost();
	const serveWebPage = await loadServeWebPage();
	const model = steeringModel(() => undefined);
	const { port, fake, secrets } = teamFileMachine([`${MARK}   ${MARK}`]);
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fake.route, ports: port, notifier: notifications.notifier, secrets });
	harnesses.push(host.harness);
	const gateway = await serveWebPage({ host, storeFile, token: TOKEN, port: 0 });
	gateways.push(gateway);
	return { host, fake, base: `http://127.0.0.1:${gateway.port}` };
}

type Opened = Awaited<ReturnType<typeof openGateway>>;

const bearer = (token: string = TOKEN) => ({ authorization: `Bearer ${token}` });

const postFile = (o: Opened, text: string, headers: Record<string, string> = bearer()) =>
	fetch(`${o.base}/api/team-file`, { method: "POST", headers: { "content-type": "application/yaml", ...headers }, body: text });

/** What a start or an input would change. */
async function hostState(o: Opened) {
	const state = await (await fetch(`${o.base}/api/state`, { headers: bearer() })).json();
	return { state, started: [...o.fake.started], inputs: await textsOf(o.host.harness, o.host.orchestratorId, "user") };
}

describe("POST /api/team-file", () => {
	it("takes a good file, and answers 401 with nothing of the file without the page token", async () => {
		const o = await openGateway();
		expect((await postFile(o, GOOD)).status).toBe(200);
		for (const headers of [{}, bearer("wrong-token-000000000000000"), bearer(`${TOKEN}x`)] as Record<string, string>[]) {
			for (const text of [GOOD, BAD]) {
				const res = await postFile(o, text, headers);
				expect(res.status).toBe(401);
				expect(await res.text()).not.toMatch(/policy|fix-one-test/);
			}
		}
	});

	it("answers 400 with the exact reason, the field and its line, and quotes no value", async () => {
		const o = await openGateway();
		const res = await postFile(o, BAD);
		expect(res.status).toBe(400);
		const { error } = (await res.json()) as { error: string };
		expect(error).toContain("policy");
		expect(error).toMatch(/\bline 4\b/i);
		expect(error).not.toContain("zq9-hidden-value-4471");
	});

	it("does not quote the source of a file that is not YAML", async () => {
		const o = await openGateway();
		const res = await postFile(o, `${GOOD}goal: zq9-hidden-value-4471\n`);
		expect(res.status).toBe(400);
		expect(await res.text()).not.toContain("zq9-hidden-value-4471");
	});

	it("starts nothing and admits no input, for a good file and for a refused one", async () => {
		const o = await openGateway();
		const before = await hostState(o);
		expect((await postFile(o, GOOD)).status).toBe(200);
		expect((await postFile(o, BAD)).status).toBe(400);
		await wait(200);
		expect(await hostState(o)).toEqual(before);
		expect(o.fake.started).toEqual([]);
	});

	it("takes a body of exactly 65,536 bytes and refuses one byte more", async () => {
		const o = await openGateway();
		expect((await postFile(o, paddedTo(GOOD, MAX_BYTES))).status).toBe(200);
		const res = await postFile(o, paddedTo(GOOD, MAX_BYTES + 1));
		expect([400, 413]).toContain(res.status);
		expect(((await res.json()) as { error: string }).error).toMatch(/65[ ,.]?536|64 ?K|too (large|big|long)/i);
	});

	it("counts bytes, not characters", async () => {
		const o = await openGateway();
		const text = paddedTo(GOOD, MAX_BYTES + 100, "€");
		expect(text.length).toBeLessThan(MAX_BYTES);
		expect([400, 413]).toContain((await postFile(o, text)).status);
	});

	it("holds the limit for a body that says no length", async () => {
		const o = await openGateway();
		const send = (text: string) => {
			const bytes = Buffer.from(text);
			const body = new ReadableStream({
				start(controller) {
					for (let at = 0; at < bytes.length; at += 4_096) controller.enqueue(bytes.subarray(at, at + 4_096));
					controller.close();
				},
			});
			return fetch(`${o.base}/api/team-file`, { method: "POST", headers: bearer(), body, duplex: "half" } as RequestInit);
		};
		expect((await send(GOOD)).status).toBe(200);
		expect([400, 413]).toContain((await send(paddedTo(GOOD, MAX_BYTES + 1))).status);
	});
});

const HEAD = "version: 1\nname: fix-one-test\n";

/** One file for each kind of fault that `yaml` reports. Several of its messages quote the source: a tag, a directive, a header, an escape, a token. */
const LIBRARY_FAULTS: [string, string][] = [
	["TAG_RESOLVE_FAILED", `${HEAD}goal: !${MARK} foo\n`],
	["TAG_RESOLVE_FAILED", `${HEAD}goal: !<tag:${MARK}> foo\n`],
	["TAG_RESOLVE_FAILED", `${HEAD}goal: !${MARK}!x foo\n`],
	["TAG_RESOLVE_FAILED", `${HEAD}goal: !!int ${MARK}\n`],
	["BAD_DIRECTIVE", `%${MARK}\n---\n${HEAD}goal: x\n`],
	["BAD_DIRECTIVE", `%YAML ${MARK}\n---\n${HEAD}goal: x\n`],
	["BAD_DQ_ESCAPE", `${HEAD}goal: "\\x${MARK}"\n`],
	["UNEXPECTED_TOKEN", `${HEAD}goal: |${MARK}\n x\n`],
	["UNEXPECTED_TOKEN", `${HEAD}goal: ]${MARK}\n`],
	["BAD_SCALAR_START", `${HEAD}goal: @${MARK}\n`],
	["DUPLICATE_KEY", `${HEAD}goal: x\n${MARK}: 1\n${MARK}: 2\n`],
	["MULTIPLE_ANCHORS", `${HEAD}goal: &a &${MARK} x\n`],
	["MULTIPLE_TAGS", `${HEAD}goal: !a !${MARK} x\n`],
	["ALIAS_PROPS", `${HEAD}goal: &${MARK} *b\n`],
	["BAD_ALIAS", `${HEAD}goal: *${MARK}:\n`],
	["BLOCK_AS_IMPLICIT_KEY", `${HEAD}goal: ${MARK}: y: z\n`],
	["BAD_INDENT", `${HEAD}goal: [\n- ${MARK}]\n`],
	["MULTILINE_IMPLICIT_KEY", `${HEAD}goal: x\n"${MARK}\n b": 1\n`],
	["KEY_OVER_1024_CHARS", `? x\n: y\n${MARK.repeat(90)}: 1\n`],
	["TAB_AS_INDENT", `${HEAD}goal: x\n\t${MARK}: 1\n`],
	["MISSING_CHAR", `${HEAD}goal: "${MARK}\n`],
	["RESOURCE_EXHAUSTION", `${HEAD}goal: ${MARK}\nsecrets: ${"[".repeat(20_000)}\n`],
];

describe("the error text of the YAML library never reaches the reply", () => {
	it.each(LIBRARY_FAULTS)("answers a %s fault with words of the host only", async (code, text) => {
		const faults = [...parseAllDocuments(text, { prettyErrors: false })].flatMap((document) => [...document.errors, ...document.warnings]);
		expect(faults.map((fault) => fault.code)).toContain(code);
		const o = await openGateway();
		const res = await postFile(o, text);
		expect(res.status).toBe(400);
		const reply = await res.text();
		expect(reply).not.toContain(MARK);
		for (const fault of faults) expect(reply).not.toContain(fault.message);
	});
});

describe("no part of a file reaches the log", () => {
	afterEach(() => void vi.restoreAllMocks());

	it("writes nothing of a good file or of a refused file to the console, the output streams, or the process warnings", async () => {
		const o = await openGateway();
		const written: string[] = [];
		const record = (...args: unknown[]) => void written.push(format(...args));
		for (const way of ["log", "error", "warn", "info", "debug", "trace", "dir"] as const) vi.spyOn(console, way).mockImplementation(record);
		vi.spyOn(process, "emitWarning").mockImplementation(record);
		for (const stream of [process.stdout, process.stderr]) {
			vi.spyOn(stream, "write").mockImplementation((chunk) => {
				written.push(String(chunk));
				return true;
			});
		}
		const good = `version: 1\nname: ${MARK}\ndescription: ${MARK}\ngoal: ${MARK}\nrepo: ${MARK}/${MARK}\nsecrets: [ZQ9HIDDEN4471]\nteamLead: {provider: ${MARK}, model: ${MARK}}\n`;
		expect((await postFile(o, good)).status).toBe(200);
		const bad = [
			...LIBRARY_FAULTS.map(([, text]) => text),
			`${HEAD}goal: ${MARK}\n${MARK}: 1\n`,
			`${HEAD}goal: secret:ZQ9HIDDEN4471 ${MARK}\n`,
			`${HEAD}goal: *${MARK}\n`,
			`${HEAD}goal: {? [${MARK}] : x}\n`,
		];
		for (const text of bad) expect((await postFile(o, text)).status).toBe(400);
		expect((await postFile(o, paddedTo(`${HEAD}goal: ${MARK}\n`, MAX_BYTES + 1))).status).toBe(413);
		await wait(50);
		vi.restoreAllMocks();
		expect(written.join("\n").toLowerCase()).not.toContain(MARK.toLowerCase());
	});
});

const postConfirm = (o: Opened, body: string, headers: Record<string, string> = bearer()) =>
	fetch(`${o.base}/api/team-file/confirm`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

const hashOf = async (o: Opened, text: string) => ((await (await postFile(o, text)).json()) as { card: { hash: string } }).card.hash;

describe("POST /api/team-file/confirm", () => {
	it("starts the job of the card once, and refuses the same card again", async () => {
		const o = await openGateway();
		const body = JSON.stringify({ text: GOOD, hash: await hashOf(o, GOOD) });
		const res = await postConfirm(o, body);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ childId: expect.any(String) });
		expect((await postConfirm(o, body)).status).toBe(409);
		expect(o.fake.started).toHaveLength(1);
	});

	it("starts nothing without the page token, for a changed text, for a body with no hash, and for a body that is too long", async () => {
		const o = await openGateway();
		const hash = await hashOf(o, GOOD);
		expect((await postConfirm(o, JSON.stringify({ text: GOOD, hash }), {})).status).toBe(401);
		expect((await postConfirm(o, JSON.stringify({ text: `${GOOD}# later\n`, hash }))).status).toBe(409);
		expect((await postConfirm(o, JSON.stringify({ text: GOOD }))).status).toBe(400);
		expect((await postConfirm(o, "not json")).status).toBe(400);
		expect((await postConfirm(o, JSON.stringify({ text: "x".repeat(MAX_BYTES * 7), hash }))).status).toBe(413);
		expect(o.fake.started).toEqual([]);
	});
});
