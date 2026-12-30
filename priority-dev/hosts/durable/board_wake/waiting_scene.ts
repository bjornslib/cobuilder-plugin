// The wake host with three started team leads that can stop: each has its own session file, and the fake `priority read` of it
// prints, fails, prints no JSON, or hangs as the scene says. It imports no test runner, so the killable child process uses it too.
import { existsSync } from "node:fs";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import type { Models } from "@earendil-works/pi-ai/models";
import type { OversightEvent } from "../team_lead_oversight/oversight_host.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { corePolicyData, editByHand, loadOpenPolicySource } from "../test_support/policy_source_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { steerTextOf } from "../test_support/steer_message.ts";
import { LEADS, type Steer } from "./steer_scene.ts";
import { startWakeHost, type TestClock } from "./wake_host.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";

type Abstention = { reason: string; detail?: string };

/** The fields of `priority read` that say whether the lead waits on the engineer, and those that an abstention leaves empty. */
export type Printed = { needs_human: boolean | null; stop_kind: "turn_end" | "question"; abstain: Abstention | null; status?: null; priority?: null; digest_abstain?: Abstention };

export const NOT_WAITING: Printed = { needs_human: false, stop_kind: "turn_end", abstain: null };
export const NEEDS_HUMAN: Printed = { needs_human: true, stop_kind: "turn_end", abstain: null };

/** What the next `priority read` of a lead does. A "hang" read answers when the scene releases it. */
export type Read = Printed | "fail" | "no-json" | "hang";

const sessionFileOf = (childId: string) => `/tmp/priority-dev-waiting/${childId}.jsonl`;
/** A session file whose newest entry is `leafId`, as the stale-Reading check of a steer reads it. */
const sessionText = (leafId: string) => `${JSON.stringify({ type: "session", id: "session" })}\n${JSON.stringify({ type: "message", id: leafId, message: { role: "assistant", content: "I stopped." } })}\n`;

export type WaitingSceneOptions = {
	/** The read of each lead until the scene says other. Omitted: needs_human true. */
	read?: Read;
	/** Runs when a `priority read` starts. */
	reading?(childId: string): void;
	observe?(event: OversightEvent): void;
	/** The model of the orchestrator. Omitted: the scripted model of the wake host. */
	models?: Models;
};

export async function startWaitingHost(storeFile: string, clock: TestClock, options: WaitingSceneOptions = {}) {
	const file = `${storeFile}.policy.json`;
	const first = !existsSync(file);
	if (first) editByHand(file, corePolicyData());
	const openPolicySource = await loadOpenPolicySource();
	const policy = openPolicySource({ file, defaultFile: file, now: clock.now, log: () => {} });

	const reads = new Map<string, Read>();
	const held = new Map<string, (printed: Printed) => void>();
	const leaves = new Map<string, string>();
	let leaf = clock.now();
	const ports: ProcessPort = {
		async run(argv, runOptions) {
			const sessionRead = sessionReadOf(argv);
			const lead = LEADS.find((childId) => argv.includes(sessionFileOf(childId)) || sessionRead === sessionFileOf(childId));
			if (lead === undefined) return fakeProcessPort({}, {}).port.run(argv, runOptions);
			if (sessionRead !== undefined) return { exitCode: 0, stdout: sessionText(leaves.get(lead) ?? "m1"), stderr: "" };
			options.reading?.(lead);
			let read = reads.get(lead) ?? options.read ?? NEEDS_HUMAN;
			if (read === "hang") read = await new Promise<Printed>((resolve) => held.set(lead, resolve));
			if (read === "fail") return { exitCode: 1, stdout: "", stderr: "read failed: cannot read the session file" };
			if (read === "no-json") return { exitCode: 0, stdout: "Traceback (most recent call last):", stderr: "" };
			leaves.set(lead, `leaf-${leaf++}`);
			const printed = { session_id: `session-${lead}`, leaf_id: leaves.get(lead), host: "pi", dialect: "pi", score_holds: true, brief: "none", status: "done", priority: "P2", steps: [], ...read };
			return { exitCode: 0, stdout: JSON.stringify(printed), stderr: "" };
		},
	};

	const steers: Steer[] = [];
	// Each steer as the lead got it. `steers` holds the same texts without the line of the host.
	const messages: string[] = [];
	// A lead in `stopped` has no process: a steer to it is refused until `restart` starts it.
	// "fails": the steer of the route throws.
	const route = { answer: "queued" as "queued" | "refused" | "fails", stopped: new Set<string>(), restarts: [] as string[], restartFails: false, restartGate: undefined as Promise<void> | undefined };
	let started = 0;
	let onStop: ((stop: { childId: string; leafId: string }) => Promise<void>) | undefined;
	const host = await startWakeHost(storeFile, clock, {
		policy,
		ports,
		observe: options.observe,
		...(options.models === undefined ? {} : { models: options.models }),
		route: {
			start: async () => {
				const childId = LEADS[started++]!;
				return { childId, sessionFile: sessionFileOf(childId) };
			},
			onStop: (handler) => void (onStop = handler),
			async steer(childId, text) {
				if (route.stopped.has(childId)) return "refused";
				steers.push({ childId, text: steerTextOf(text) });
				messages.push(text);
				if (route.answer === "fails") throw new Error("fake: the steer did not reach the team lead");
				return route.answer;
			},
			running: (childId) => !route.stopped.has(childId),
			async restart(childId) {
				route.restarts.push(childId);
				// A test holds the restart open here, so that other callers arrive while it runs.
				await route.restartGate;
				if (route.restartFails) throw new Error("fake: the team lead did not start");
				route.stopped.delete(childId);
			},
		},
	});
	const addresses: Record<string, string> = {};
	if (first) for (const _ of LEADS) await host.startTeamLead("Fix the reader queue");
	for (const lead of LEADS) {
		const help = await host.call(lead, { action: "help" });
		const address = /\/root\/[A-Za-z0-9_/-]+?(?=\\)/.exec(help)?.[0];
		if (address === undefined) throw new Error(`no seat address in ${help}`);
		addresses[lead] = address;
	}
	/** Wait while the page shows the reading of a lead as in progress: the stop handler need not wait for it. */
	const readingEnded = async (childId: string): Promise<void> => {
		for (let i = 0; i < 250; i++) {
			const lead = (await webPageState(host.oversight, storeFile)).teamLeads.find((found) => found.id === childId) as { reading?: { state: string } } | undefined;
			if (lead?.reading?.state !== "reading") return;
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		throw new Error(`the reading of ${childId} did not end`);
	};
	return {
		...host,
		steers,
		messages,
		route,
		addresses,
		/**
		 * One stop of a lead, with what `priority read` of it does. It settles when the stop handler of the host does and, unless the read
		 * hangs, when the reading ended: also for a failed read, where the handler may reject.
		 */
		async stop(childId: string, read: Read, leafId = "m1"): Promise<void> {
			reads.set(childId, read);
			await onStop!({ childId, leafId }).catch((error: unknown) => {
				if (read !== "fail" && read !== "no-json") throw error;
			});
			if (read !== "hang") await readingEnded(childId);
		},
		/** Answer the hanging read of a lead. */
		async release(childId: string, printed: Printed): Promise<void> {
			for (let i = 0; i < 100 && !held.has(childId); i++) await new Promise((resolve) => setTimeout(resolve, 20));
			held.get(childId)!(printed);
			await readingEnded(childId);
		},
	};
}
