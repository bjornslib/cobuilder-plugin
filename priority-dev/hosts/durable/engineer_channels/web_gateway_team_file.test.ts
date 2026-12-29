import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { steeringModel } from "../test_support/steering_model.ts";
import { context, textsOf } from "../test_support/transcript_reader.ts";
import { loadServeWebPage, type WebGateway } from "../test_support/web_channel_modules.ts";

// openrig-borrowings slice 30, `POST /api/team-file`. The body is the text of the file. The gateway runs on a real node:http server in front of the oversight
// host, with a fake route, a fake process port, and the scripted model. Loading a file starts nothing and admits no input.

const TOKEN = "gateway-token-8d41e6c0a9";
const MAX_BYTES = 65_536;
const GOOD = "version: 1\nname: fix-one-test\ngoal: Fix the failing test and show the test output.\n";
const BAD = `${GOOD}policy: zq9-hidden-value-4471\n`;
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
	const { port } = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }, structuredClone(STEERABLE_READ_OUTPUT));
	const fake = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fake.route, ports: port, notifier: notifications.notifier });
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
