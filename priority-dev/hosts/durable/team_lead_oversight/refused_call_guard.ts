// Ends a run of the orchestrator after 5 identical refused tool calls in a row: a model can repeat such a call without end.
// The run ends at the round boundary with `terminate`, not with `abort()`, which would withdraw the queued inputs.
import type { Context } from "@earendil-works/chord/context";
import type { AssistantMessage, Message } from "@earendil-works/pi-ai";
import { AssistantEntry, defineExtension, defineTask, type EntryId, GenerationTask, hook, type HookApi, hookTask, LiveDoc } from "@earendil-works/pi-durable";

/** The `details` of a tool result that refuses its call with no error. The guard counts it as refused, as it counts an error. */
export const REFUSED_DETAILS = { refused: true };

const LIMIT = 5;
/** How many of the newest entries of the run the guard reads. They hold more than `LIMIT` rounds. */
const PAGE = 200;

type Call = { key: string; name: string; refused: boolean };

/** The same call gives the same text, whatever the order of the keys of its arguments. */
const callKey = (name: string, args: unknown) =>
	JSON.stringify([name, args], (_key, value: unknown) =>
		typeof value === "object" && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value,
	);

/** The tool calls that ran, in call order, each with whether its result refused it. */
function callsOf(messages: Message[]): Call[] {
	const calls: Call[] = [];
	// A provider may use a call id again, so a result goes to the newest call with its id.
	const byId = new Map<string, Call>();
	for (const message of messages) {
		if (message.role === "toolResult") {
			const call = byId.get(message.toolCallId);
			if (call !== undefined) call.refused = message.isError || (message.details as { refused?: unknown } | undefined)?.refused === true;
		} else if (message.role === "assistant" && message.stopReason === "toolUse") {
			for (const block of message.content) {
				if (block.type !== "toolCall") continue;
				const call = { key: callKey(block.name, block.arguments), name: block.name, refused: false };
				calls.push(call);
				byId.set(block.id, call);
			}
		}
	}
	return calls;
}

/** The tool of the newest `LIMIT` calls, when they are one call that was refused each time. */
function repeatedRefusal(calls: Call[]): string | undefined {
	const newest = calls.slice(-LIMIT);
	const first = newest[0];
	return newest.length === LIMIT && newest.every((call) => call.refused && call.key === first!.key) ? first!.name : undefined;
}

/** The newest messages of the current run, oldest first. */
async function runMessages(api: HookApi, assistant: EntryId, context: Context): Promise<Message[]> {
	const live = await api.snapshot(LiveDoc, api.conversationId, context);
	const page = await api.entries({ minEntryId: live?.run?.first ?? assistant, order: "descending" }, PAGE, undefined, context);
	return page.items.toReversed().flatMap((entry) => entry.model ?? []);
}

type EndInput = { tool: string; api: string; provider: string; model: string };

/** What the engineer reads where the run ended. It is an answer of the orchestrator, so the page and Telegram show it. */
function note(input: EndInput, timestamp: number): AssistantMessage {
	const { tool, api, provider, model } = input;
	const text = `The host ended this turn: ${LIMIT} identical calls of \`${tool}\` in a row were refused.`;
	const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
	return { role: "assistant", content: [{ type: "text", text }], api, provider, model, usage, stopReason: "stop", timestamp };
}

const EndRepeatedRun = defineTask<EndInput, { phase: "end" }, { terminate: true }>({
	name: "priority.end_repeated_run",
	version: 1,
	initial: () => ({ phase: "end" }),
	abort: (_task, runtime, context) => runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
	phases: {
		end: async (task, runtime, context) => {
			await runtime.commit(async (tx) => {
				await tx.appendEntry(AssistantEntry, runtime.conversationId, { model: [note(task.input, runtime.now())] });
				return { status: "terminal", outcome: { status: "completed", result: { terminate: true } } };
			}, context);
		},
	},
});

export const refusedCallGuard = defineExtension({
	name: "refused-call-guard",
	tasks: [EndRepeatedRun],
	hooks: [
		hook(GenerationTask, {
			afterTools: async (assistant, _results, api, context) => {
				const messages = await runMessages(api, assistant, context);
				const tool = repeatedRefusal(callsOf(messages));
				if (tool === undefined) return undefined;
				const { api: modelApi, provider, model } = messages.findLast((message) => message.role === "assistant") as AssistantMessage;
				return { tasks: [hookTask(EndRepeatedRun, { tool, api: modelApi, provider, model })] };
			},
		}),
	],
});
