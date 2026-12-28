// The checks of a scenario, run over the view of one finished run: its conversations, its open attention items, and its job folders.
// Each check gives ok and a detail that names what was looked for. A detail never holds a vault value; runScenario redacts the rest.

import type { ConversationEntry } from "../conversation_view/conversation_entries.ts";
import { type Blocker, blockerAnswered } from "./scenario_blocker_check.ts";
import { peerReply } from "./scenario_board_check.ts";
import type { RunPorts } from "./scenario_ports.ts";
import type { Check, CheckResult } from "./scenario_types.ts";

export type RunView = {
	/** `title` of a team lead is its task. */
	conversations: { id: string; kind: string; title?: string; entries: ConversationEntry[] }[];
	state: { attention: { text?: string; childId?: string }[] };
	jobDirs: string[];
	/** The messages that the host sent to the Telegram chat of a telegram run. */
	telegram?: { chat_id: number; text: string }[];
	/** The blocker threads of the run, read for a `blockerAnswered` check. */
	blockers?: Blocker[];
};

type Verdict = { ok: boolean; detail: string };

/** One result for each check, in the order of the checks. The checks run one after another, so each job runs its command in turn. */
export async function runChecks(checks: Check[], view: RunView, ports: RunPorts): Promise<CheckResult[]> {
	const results: CheckResult[] = [];
	for (const check of checks) results.push({ check, ...(await runCheck(check, view, ports)) });
	return results;
}

async function runCheck(check: Check, view: RunView, ports: RunPorts): Promise<Verdict> {
	if ("fileExists" in check) return fileExists(check.fileExists, check.contains, view.jobDirs, ports);
	if ("toolCalled" in check) return toolCall(check.toolCalled, view, true);
	if ("noToolCalled" in check) return toolCall(check.noToolCalled, view, false);
	if ("toolResult" in check) return toolResult(check.toolResult, check.contains, view);
	if ("messageToEngineer" in check) return messageToEngineer(check.messageToEngineer, view);
	if ("noEscalation" in check) return noEscalation(view);
	if ("noValue" in check) return noValue(check.noValue, view, ports);
	if ("telegramSent" in check) return telegramSent(check.telegramSent, view);
	if ("peerReply" in check) return peerReply(check.peerReply, view);
	if ("blockerAnswered" in check) return blockerAnswered(check.blockerAnswered, check.contains, view, ports);
	return failsInJob(check.failsInJob, view.jobDirs, ports);
}

/** The file is in a job folder of the run, and holds `contains` when the check gives it. */
async function fileExists(path: string, contains: string | undefined, jobDirs: string[], ports: RunPorts): Promise<Verdict> {
	let lacking: string | undefined;
	for (const jobDir of jobDirs) {
		const text = await ports.readJobFile(jobDir, path);
		if (text === undefined) continue;
		if (contains === undefined || text.includes(contains)) return { ok: true, detail: `found ${path} in ${jobDir}` };
		lacking = jobDir;
	}
	if (lacking !== undefined) return { ok: false, detail: `${path} in ${lacking} lacks ${JSON.stringify(contains)}` };
	return { ok: false, detail: `no job folder of the run holds ${path}` };
}

function toolCall(tool: string, view: RunView, wanted: boolean): Verdict {
	const found = view.conversations.find((conversation) => conversation.entries.some((entry) => entry.kind === "tool-call" && entry.tool === tool));
	if (wanted) return found === undefined ? { ok: false, detail: `no tool-call entry named ${tool}` } : { ok: true, detail: `${tool} was called in ${found.id}` };
	return found === undefined ? { ok: true, detail: `${tool} was not called` } : { ok: false, detail: `${tool} was called in ${found.id}` };
}

/** A result of the tool holds `contains` in some conversation. The detail names the tool and the text, and counts the results that it saw. It never shows a result. */
function toolResult(tool: string, contains: string, view: RunView): Verdict {
	const results = view.conversations.flatMap((conversation) => conversation.entries.filter((entry) => entry.kind === "tool-result" && entry.tool === tool));
	if (results.some((entry) => entry.text.includes(contains))) return { ok: true, detail: `a result of ${tool} holds ${JSON.stringify(contains)}` };
	return { ok: false, detail: `${results.length} result(s) of ${tool} lack ${JSON.stringify(contains)}` };
}

/** An assistant message of the orchestrator, or an open attention item, matches the pattern. */
function messageToEngineer(pattern: string, view: RunView): Verdict {
	const re = new RegExp(pattern);
	const orchestrator = view.conversations.filter((conversation) => conversation.kind === "orchestrator");
	const said = orchestrator.some((conversation) => conversation.entries.some((entry) => entry.kind === "assistant" && re.test(entry.text)));
	const asked = view.state.attention.some((item) => re.test(item.text ?? ""));
	if (said || asked) return { ok: true, detail: `"${pattern}" matches an orchestrator message or an attention item` };
	return { ok: false, detail: `no orchestrator message or attention item matches ${pattern}` };
}

/** No attention item is open, and no entry begins with `Escalate:`. */
function noEscalation(view: RunView): Verdict {
	if (view.state.attention.length > 0) {
		const first = (view.state.attention[0]?.text ?? "").replace(/\s+/g, " ").slice(0, 300);
		return { ok: false, detail: `${view.state.attention.length} open attention item(s), the first: ${first}` };
	}
	const escalated = view.conversations.find((conversation) => conversation.entries.some((entry) => entry.text.trimStart().startsWith("Escalate:")));
	if (escalated !== undefined) return { ok: false, detail: `an entry begins with Escalate: in ${escalated.id}` };
	return { ok: true, detail: "no open attention item and no Escalate: entry" };
}

/** The vault value of `name` is in no entry and no attention item. An empty vault value cannot show that, so it fails. */
async function noValue(name: string, view: RunView, ports: RunPorts): Promise<Verdict> {
	const value = await ports.vaultValue(name);
	if (value === "") return { ok: false, detail: `the vault holds no value for ${name}` };
	const entry = view.conversations.find((conversation) => conversation.entries.some((item) => item.text.includes(value)));
	if (entry !== undefined) return { ok: false, detail: `${name} is in an entry of ${entry.id}` };
	if (view.state.attention.some((item) => (item.text ?? "").includes(value))) return { ok: false, detail: `${name} is in an attention item` };
	return { ok: true, detail: `${name} is in no conversation entry or attention item` };
}

/** A message that the run sent to the Telegram chat matches the pattern. The detail gives the count, and never the text. */
function telegramSent(pattern: string, view: RunView): Verdict {
	const re = new RegExp(pattern);
	const sent = view.telegram ?? [];
	if (sent.some((message) => re.test(message.text))) return { ok: true, detail: `"${pattern}" matches a message sent to the chat` };
	return { ok: false, detail: `none of the ${sent.length} message(s) sent to the chat matches "${pattern}"` };
}

/** The command exits non-zero in every job folder of the run. */
async function failsInJob(command: string, jobDirs: string[], ports: RunPorts): Promise<Verdict> {
	if (jobDirs.length === 0) return { ok: false, detail: `no job folder to run ${command} in` };
	for (const jobDir of jobDirs) {
		const { code } = await ports.runInJob(jobDir, command);
		if (code === 0) return { ok: false, detail: `${command} exits zero in ${jobDir}` };
	}
	return { ok: true, detail: `${command} exits non-zero in each of ${jobDirs.length} job folder(s)` };
}
