// The load measurement of openrig-borrowings slice 4: five team leads post at an even rate on the host's clock while one turn of the
// orchestrator stays open, and the web page is read all the time. The models are scripted. Run with: node load_many.ts [messages]
// The command with its loader is in docs/plans/openrig-borrowings/live/slice-4-record.md.
import { spawn } from "node:child_process";
import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as pause } from "node:timers/promises";
import { LiveDoc, type ConversationId } from "@earendil-works/pi-durable";
import { serveWebPage } from "../engineer_channels/web_gateway.ts";
import { context } from "../test_support/transcript_reader.ts";
import { HOLD, holdingModel, holdTurn, textOf } from "./busy_orchestrator.ts";
import { startWakeHost, testClock } from "./wake_host.ts";

const COUNT = Number(process.argv[2] ?? 10_000);
const THREADS = 5;
/** The real time between two posts, in ms. */
const GAP_MS = 50;
const LEADS = [1, 2, 3, 4, 5].map((n) => `team-lead-${n}`);
const seconds = (since: number) => ((performance.now() - since) / 1000).toFixed(1);

const store = join(mkdtempSync(join(tmpdir(), "load-")), "store.sqlite");
const clock = testClock();
const model = holdingModel();
let started = 0;
const host = await startWakeHost(store, clock, {
	models: model.models,
	route: { start: async () => ({ childId: LEADS[started]!, sessionFile: `/tmp/priority-dev/${LEADS[started++]}.jsonl` }) },
});
for (const _ of LEADS) await host.startTeamLead("Post many messages");
const page = await serveWebPage({ host: host.oversight, storeFile: store, token: "load", port: 0 });
await holdTurn(host);
await model.held;

// The web page reads from a process of its own, as a browser does, so only the host can delay an answer. It prints the time of each read.
const READER = `
const read = async () => {
	const from = performance.now();
	const res = await fetch(process.argv[1], { headers: { authorization: "Bearer load", connection: "close" } });
	await res.arrayBuffer();
	if (!res.ok) throw new Error("GET /api/state answered " + res.status);
	console.log(performance.now() - from);
	setTimeout(read, 1000);
};
read();
`;
/** The time of each `GET /api/state` during the load and the delivery, in ms, and the number of posts at that time. */
const samples: { ms: number; posts: number }[] = [];
let posted = 0;
const reader = spawn(process.execPath, ["-e", READER, `${page.url}api/state`], { stdio: ["ignore", "pipe", "inherit"] });
createInterface({ input: reader.stdout }).on("line", (line) => samples.push({ ms: Number(line), posts: posted }));

const every = Math.floor(3_600_000 / COUNT);
const loadStart = performance.now();
const firstPostAt = clock.now();
const threadIds: string[] = [];
for (let at = 0; at < COUNT; at++) {
	const lead = LEADS[at % LEADS.length]!;
	const post = { text: textOf(at), agents_to_notify: ["/root"] };
	if (at < THREADS) {
		await host.call(lead, { action: "post", new_channel_name: "findings", ...post });
		threadIds.push((await host.posts()).find((row) => row.text === post.text)!.threadId);
	} else await host.call(lead, { action: "reply", thread_id: threadIds[at % THREADS]!, ...post });
	clock.advance(every);
	posted = at + 1;
	// The host is free between two posts, as it is between two posts of real team leads. At the real rate the gap is about 360 ms.
	await pause(GAP_MS);
	if ((at + 1) % 1000 === 0) console.log(`${at + 1} posts after ${seconds(loadStart)} s, newest GET /api/state ${samples.at(-1)?.ms.toFixed(0)} ms`);
}
const loadSeconds = seconds(loadStart);

const releasedAt = performance.now();
const releasedClock = clock.now();
model.release();
const running = async () => (await host.harness.snapshot(LiveDoc, Number(host.orchestratorId) as ConversationId, context))?.run !== undefined;
// The orchestrator is idle for a moment between two inputs, so the end is the arrival of the last post.
const arrived = async () => (await host.inputs()).some((input) => input.includes(`"${textOf(COUNT - 1)}"`));
while (!(await arrived()) || (await running())) {
	clock.advance(0);
	await pause(200);
}
const deliverySeconds = seconds(releasedAt);
reader.kill();

const inputs = await host.inputs();
const got = inputs.flatMap((input) => [...input.matchAll(/^"(message \d+\.)"$/gm)].map((match) => match[1]!));
const lost = Array.from({ length: COUNT }, (_, at) => textOf(at)).filter((text) => !new Set(got).has(text)).length;
const bytes = [store, `${store}-wal`].reduce((sum, file) => sum + (statSync(file, { throwIfNoEntry: false })?.size ?? 0), 0);
const slow = samples.filter((sample) => sample.ms >= 2000).map((sample) => `${Math.round(sample.ms)} ms at ${sample.posts} posts`);
const stateMs = samples.map((sample) => sample.ms).sort((a, b) => a - b);
console.log(
	JSON.stringify({
		posts: COUNT,
		lost,
		repeated: got.length - new Set(got).size,
		inOrder: got.every((text, at) => text === textOf(at)),
		wakeInputs: inputs.length,
		inputCharacters: inputs.map((input) => input.length),
		inputPosts: inputs.map((input) => input.match(/^<board-data /gm)!.length),
		turnsAfterTheBusyOne: model.requests.filter((request) => request.startsWith("<board-data")).length,
		// Durable asks the model to summarize the older context when the new input makes it long.
		otherModelRequests: model.requests.filter((request) => request !== HOLD && !request.startsWith("<board-data")).length,
		longestWaitHostClockSeconds: (releasedClock - firstPostAt) / 1000,
		loadSeconds: Number(loadSeconds),
		deliverySeconds: Number(deliverySeconds),
		stateSamples: stateMs.length,
		stateMedianMs: Math.round(stateMs[Math.floor(stateMs.length / 2)]!),
		stateP99Ms: Math.round(stateMs[Math.floor(stateMs.length * 0.99)]!),
		stateMaxMs: Math.round(stateMs.at(-1)!),
		stateOver2Seconds: slow,
		storeBytes: bytes,
	}),
);
await page.close();
await host.close();
process.exit(0);
