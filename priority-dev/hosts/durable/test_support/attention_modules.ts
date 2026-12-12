import type { Harness } from "@earendil-works/pi-durable";
import { exportOf, loadWaitingWorkReport } from "./host_modules.ts";
import type { GateDecision, OrchestratorState, SteerDeps } from "./steer_gate_modules.ts";

/**
 * The pinned contract of attention_notification/attention_item.ts and attention_notification/attention_notifier.ts (slice 12).
 *
 * The level rule is `schemas.md` section 7, read for the Reading that the decision answers: the Reading priority P1 is class 0,
 * which is N0; P2 is class 1, which is N1; P3 is class 2 or 3, which is N2. A Reading with no priority, or no Reading at all, gives N2.
 */
export type AttentionLevel = "N0" | "N1" | "N2";

export type AttentionItem = {
	childId: string;
	level: AttentionLevel;
	verdict: "ASK" | "DENY";
	ruleId: string;
	actionHash: string;
	readingHash: string;
};

/** What `openAttention` needs besides the decision: the Durable harness, and the state that holds the newest Reading of each team lead. */
export type AttentionDeps = { harness: Harness; state(): OrchestratorState };

export type Notifier = { send(item: AttentionItem): Promise<void> };

/** `notifier` gets each new item. */
export type NotifyDeps = AttentionDeps & { notifier: Notifier };

export type OpenAttention = (d: GateDecision, childId: string, deps: AttentionDeps) => Promise<AttentionItem | null>;
export type CloseAttention = (harness: Harness, actionHash: string) => Promise<void>;
export type AttentionOnBlocked = (deps: NotifyDeps) => NonNullable<SteerDeps["onBlocked"]>;

export const loadOpenAttention = () => exportOf<OpenAttention>("../attention_notification/attention_item.ts", "openAttention");
export const loadCloseAttention = () => exportOf<CloseAttention>("../attention_notification/attention_item.ts", "closeAttention");
export const loadAttentionOnBlocked = () => exportOf<AttentionOnBlocked>("../attention_notification/attention_notifier.ts", "attentionOnBlocked");

/**
 * A fake notifier. `sent` lists each item it got, and `attentionAtSend` lists the attention items that the store showed at that moment
 * (so a test sees whether the item was open before the send). `fail` makes the next sends throw.
 */
export async function fakeNotifier(storeFile: string, fail?: Error) {
	const waitingWorkReport = await loadWaitingWorkReport();
	const sent: AttentionItem[] = [];
	const attentionAtSend: object[][] = [];
	const notifier: Notifier = {
		async send(item) {
			sent.push(item);
			attentionAtSend.push(waitingWorkReport(storeFile).attention);
			if (fail !== undefined) throw fail;
		},
	};
	return { notifier, sent, attentionAtSend };
}
