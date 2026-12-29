// Run one scenario: start a throwaway host, post the goal, poll it until the run is done or stopped, run the checks, then stop the host and remove the run.
// The run is done when enough team leads exist, each has stopped and has no turn in progress, the entries hold still for idleSeconds after that, and no
// attention item is open. A scenario with `allowGrants` allows that many grant items. It stops at the cost cap or the time limit.
// Every path ends in the cleanup, and no vault value reaches the result. `{{fact}}` in the goal and the checks is a value that each run makes anew.

import { randomBytes } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConversationEntry, ConversationSummary } from "../conversation_view/conversation_entries.ts";
import type { StateTeamLead } from "../engineer_channels/web_page_state.ts";
import { recordingOf } from "../scenario_replay/scenario_recording.ts";
import { type FakeTelegram, SCENARIO_USER, startFakeTelegram } from "../scenario_telegram/fake_telegram.ts";
import type { Blocker } from "./scenario_blocker_check.ts";
import { runChecks, type RunView } from "./scenario_checks.ts";
import type { RunPorts, StartedHost, TelegramHost } from "./scenario_ports.ts";
import type { Scenario, ScenarioResult, StopReason } from "./scenario_types.ts";

/** `fakeTelegram` starts the fake Bot API of a telegram run. It defaults to the real fake. */
export type RunScenarioOptions = { jobsRoot: string; port: number; ports: RunPorts; fakeTelegram?: () => Promise<FakeTelegram> };

const POLL_MS = 2_000;
const REQUEST_MS = 30_000;
/** A press on a grant item answers only when the team lead started, with its clone. */
const PRESS_MS = 5 * 60_000;
const MINUTE_MS = 60_000;
const DEFAULT_IDLE_SECONDS = 60;
const DEFAULT_MIN_TEAM_LEADS = 1;
const FACT = "{{fact}}";

/** The cost of the run so far, read at each poll and kept for a result that fails before the end. */
type Meter = { costUsd: number };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

async function gatewayJson(host: StartedHost, path: string): Promise<unknown> {
	const res = await fetch(new URL(path, host.url), { headers: { authorization: `Bearer ${host.token}` }, signal: AbortSignal.timeout(REQUEST_MS) });
	if (!res.ok) throw new Error(`the host gave ${res.status} for ${path}`);
	return res.json();
}

async function summariesOf(host: StartedHost): Promise<ConversationSummary[]> {
	const body = await gatewayJson(host, "api/conversations");
	if (!Array.isArray(body)) throw new Error("the host gave no conversation list");
	return body as ConversationSummary[];
}

async function entriesOf(host: StartedHost, id: string): Promise<ConversationEntry[]> {
	const body = await gatewayJson(host, `api/conversation/${encodeURIComponent(id)}`);
	if (!isRecord(body) || !Array.isArray(body.entries)) throw new Error(`the host gave no entries for ${id}`);
	return body.entries as ConversationEntry[];
}

/** The open attention items and the team leads of `GET /api/state`. An older host checkout gives no `lastStopAt` and no `turnRunning`. */
async function stateOf(host: StartedHost): Promise<{ attention: RunView["state"]["attention"]; teamLeads: Partial<StateTeamLead>[] }> {
	const body = await gatewayJson(host, "api/state");
	if (!isRecord(body) || !Array.isArray(body.attention) || !Array.isArray(body.teamLeads)) throw new Error("the host gave no attention list or no team lead list");
	return { attention: body.attention as RunView["state"]["attention"], teamLeads: body.teamLeads as Partial<StateTeamLead>[] };
}

/** The threads of the channel `blockers` that the store names a raiser for, with their posts. A plain post there has none. */
async function blockersOf(host: StartedHost, ports: RunPorts, storeFile: string): Promise<Blocker[]> {
	const raisers = await ports.blockerRaisers(storeFile);
	const body = await gatewayJson(host, "api/board");
	if (!isRecord(body) || !Array.isArray(body.threads)) throw new Error("the host gave no board");
	const raised = (body.threads as { id: string; channel: string }[]).filter((thread) => thread.channel === "blockers" && Object.hasOwn(raisers, thread.id));
	return Promise.all(
		raised.map(async ({ id }) => {
			const thread = await gatewayJson(host, `api/board/thread/${encodeURIComponent(id)}`);
			if (!isRecord(thread) || !Array.isArray(thread.posts)) throw new Error(`the host gave no posts for thread ${id}`);
			return { childId: raisers[id] as string, posts: thread.posts as Blocker["posts"] };
		}),
	);
}

/** Press Allow on each new grant item, up to `allowGrants` in the run. `pressed` keeps them, so a failed start is not pressed again. */
async function allowGrants(s: Scenario, host: StartedHost, attention: RunView["state"]["attention"], pressed: Set<string>): Promise<void> {
	for (const item of attention as { kind?: string; actionHash: string }[]) {
		if (item.kind !== "grant" || pressed.has(item.actionHash) || pressed.size >= (s.allowGrants ?? 0)) continue;
		pressed.add(item.actionHash);
		const res = await fetch(new URL("api/item", host.url), {
			method: "POST",
			headers: { authorization: `Bearer ${host.token}`, "content-type": "application/json" },
			body: JSON.stringify({ actionHash: item.actionHash, decision: "allow" }),
			signal: AbortSignal.timeout(PRESS_MS),
		});
		if (!res.ok) throw new Error(`the host refused the press: ${res.status}`);
	}
}

/** The goal, then one `secret:NAME` line for each secret of the scenario. */
function goalTextOf(s: Scenario): string {
	return [s.goal, ...(s.secrets ?? []).map((name) => `secret:${name}`)].join("\n");
}

/** A web run posts the goal to the gateway. A telegram run pushes it to the fake, as an update of the chat. */
async function deliverGoal(s: Scenario, host: StartedHost, fake: FakeTelegram | undefined): Promise<void> {
	if (fake !== undefined) return fake.push(goalTextOf(s));
	const res = await fetch(new URL("api/answer", host.url), {
		method: "POST",
		headers: { authorization: `Bearer ${host.token}`, "content-type": "application/json" },
		body: JSON.stringify({ text: goalTextOf(s), requestId: `scenario-${s.name}` }),
		signal: AbortSignal.timeout(REQUEST_MS),
	});
	if (!res.ok) throw new Error(`the host refused the goal: ${res.status}`);
}

/** The host's Telegram part: the fake's URL, and the scenario user, which the fake gives its updates. */
function telegramOf(fake: FakeTelegram | undefined): TelegramHost | undefined {
	if (fake === undefined) return undefined;
	return { baseUrl: fake.baseUrl, userId: SCENARIO_USER.id, username: SCENARIO_USER.username };
}

/**
 * Poll every 2 s until the run is done, the cost cap is reached, or the time limit ends. Each poll reads the entry counts, the attention items, and what each
 * team lead does. A team lead at work may add no entry for a long time, so the idle time starts only when each one has stopped and runs no turn.
 */
async function pollUntilStop(s: Scenario, host: StartedHost, ports: RunPorts, begin: number, meter: Meter): Promise<StopReason> {
	const idleMs = (s.idleSeconds ?? DEFAULT_IDLE_SECONDS) * 1000;
	const minTeamLeads = s.minTeamLeads ?? DEFAULT_MIN_TEAM_LEADS;
	let mark = "";
	let changedAt = begin;
	const pressed = new Set<string>();
	for (;;) {
		const now = ports.now();
		const summaries = await summariesOf(host);
		const { attention, teamLeads: leads } = await stateOf(host);
		await allowGrants(s, host, attention, pressed);
		const atWork = leads.some((lead) => lead.lastStopAt === null || lead.turnRunning === true);
		const fingerprint = summaries.map((summary) => `${summary.id}:${summary.entries}`).join(",");
		if (atWork || fingerprint !== mark) {
			mark = fingerprint;
			changedAt = now;
		}
		meter.costUsd = await ports.costUsd();
		const teamLeads = summaries.filter((summary) => summary.kind === "team-lead").length;
		if (teamLeads >= minTeamLeads && attention.length === 0 && now - changedAt >= idleMs) return "done";
		if (meter.costUsd >= s.maxCostUsd) return "cost-cap";
		if (now - begin >= s.maxMinutes * MINUTE_MS) return "timeout";
		await ports.sleep(POLL_MS);
	}
}

/** The conversations with their entries, the attention items, and the Telegram messages, as the checks see them. */
async function readView(host: StartedHost, ports: RunPorts, telegram: RunView["telegram"]): Promise<RunView> {
	const conversations = await Promise.all(
		(await summariesOf(host)).map(async (summary) => ({ id: summary.id, kind: summary.kind, title: summary.title, entries: await entriesOf(host, summary.id) })),
	);
	return { conversations, state: { attention: (await stateOf(host)).attention }, jobDirs: await ports.jobDirs(), telegram };
}

/** Replace each of `targets` with `by` in every string of `value`. */
function replaceDeep<T>(value: T, targets: string[], by: string): T {
	if (typeof value === "string") return targets.reduce((text, target) => text.replaceAll(target, by), value) as T;
	if (Array.isArray(value)) return value.map((item) => replaceDeep(item, targets, by)) as T;
	if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceDeep(item, targets, by)])) as T;
	return value;
}

/** The result with each vault value of the scenario removed: the secrets it names, and the names of its noValue checks. */
async function redacted(s: Scenario, ports: RunPorts, result: ScenarioResult): Promise<ScenarioResult> {
	const names = new Set([...(s.secrets ?? []), ...s.expect.flatMap((check) => ("noValue" in check ? [check.noValue] : []))]);
	const values = (await Promise.all([...names].map((name) => ports.vaultValue(name)))).filter((value) => value !== "");
	return replaceDeep(result, values, "[redacted]");
}

/** Why a run that did not end as done was still waiting: the team lead conversations, and the first open attention item. */
function waitingNote(view: RunView): string {
	const teamLeads = view.conversations.filter((conversation) => conversation.kind === "team-lead").length;
	const first = (view.state.attention[0]?.text ?? "").replace(/\s+/g, " ").slice(0, 300);
	const failure = view.conversations.flatMap((conversation) => conversation.entries).find((entry) => entry.text.includes("started: none"));
	const failed = failure === undefined ? "" : `; a start failed: ${failure.text.replace(/\s+/g, " ").slice(0, 400)}`;
	return `still waiting: ${teamLeads} team lead conversation(s), ${view.state.attention.length} open attention item(s)${first === "" ? "" : `, the first: ${first}`}${failed}`;
}

/** Run `s` on a host of its own, and give the result. The host and the fake stop, and the run is removed, on every path. */
export async function runScenario(scenario: Scenario, o: RunScenarioOptions): Promise<ScenarioResult> {
	const s = replaceDeep(scenario, [FACT], randomBytes(6).toString("hex"));
	const { ports } = o;
	const begin = ports.now();
	const storeFile = join(await mkdtemp(join(tmpdir(), "scenario-store-")), "store.json");
	const meter: Meter = { costUsd: 0 };
	let host: StartedHost | undefined;
	let fake: FakeTelegram | undefined;
	try {
		fake = s.channel === "telegram" ? await (o.fakeTelegram ?? startFakeTelegram)() : undefined;
		host = await ports.startHost({ port: o.port, storeFile, jobsRoot: o.jobsRoot, telegram: telegramOf(fake) });
		await deliverGoal(s, host, fake);
		const stopped = await pollUntilStop(s, host, ports, begin, meter);
		const minutes = (ports.now() - begin) / MINUTE_MS;
		const view = await readView(host, ports, fake?.sent() ?? []);
		if (s.expect.some((check) => "blockerAnswered" in check)) view.blockers = await blockersOf(host, ports, storeFile);
		const checks = await runChecks(s.expect, view, ports);
		const waiting = stopped === "done" ? [] : [{ error: waitingNote(view) }];
		return await redacted(s, ports, { name: s.name, passed: stopped === "done" && checks.every((check) => check.ok), checks, costUsd: meter.costUsd, minutes, stopped, recording: recordingOf(s, view), ...waiting[0] });
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return await redacted(s, ports, { name: s.name, passed: false, checks: [], costUsd: meter.costUsd, minutes: (ports.now() - begin) / MINUTE_MS, stopped: "failed", error: message });
	} finally {
		try {
			await host?.stop();
		} finally {
			try {
				await fake?.stop();
			} finally {
				await ports.removeRun({ jobsRoot: o.jobsRoot, storeFile });
			}
		}
	}
}
