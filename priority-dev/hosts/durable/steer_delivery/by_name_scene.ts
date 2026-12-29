// The waiting host with three leads, for a steer that names a lead and its text only, in each state that the reading of a lead can have.
import { expect } from "vitest";
import { openWaiting, type Waiting } from "../board_wake/held_item_scene.ts";
import { LEADS } from "../board_wake/steer_scene.ts";
import { NEEDS_HUMAN, NOT_WAITING, type Read } from "../board_wake/waiting_scene.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { corePolicyData, editByHand } from "../test_support/policy_source_modules.ts";

export { NEEDS_HUMAN, NOT_WAITING, openWaiting, type Waiting };
export const [, B] = LEADS;
export const NAME_OF_B = "lead-8";
export const CONTINUE = "Run the tests again.";

/** What `priority read` prints, with exit 0, when its model call fails. */
export const ABSTAINED = { needs_human: null, stop_kind: "turn_end", status: null, priority: null, abstain: { reason: "model_error", detail: "404 page not found" } } as Read;

export const withContinueStep = (printed: object) => ({ ...printed, steps: [{ kind: "continue", text: CONTINUE }] }) as Read;

/** Brings lead B into one reading state, and answers how to end it. */
export type LeadState = (h: Waiting) => Promise<() => Promise<void>>;

const done = async () => {};

export const runningReading: LeadState = async (h) => {
	await h.stop(B, "hang");
	const page = await webPageState(h.oversight, h.store);
	expect((page.teamLeads.find((lead) => lead.id === B) as { reading?: { state: string } } | undefined)?.reading?.state).toBe("reading");
	return () => h.release(B, NOT_WAITING);
};

export const READING_STATES: [string, LeadState][] = [
	["no reading", async () => done],
	["a failed reading", async (h) => (await h.stop(B, "fail"), done)],
	["an abstained reading", async (h) => (await h.stop(B, ABSTAINED), done)],
	["a reading that runs", runningReading],
	["a reading that is three days old", async (h) => (await h.stop(B, NOT_WAITING), h.clock.advance(3 * 86_400_000), done)],
];

export const steer = (h: Waiting, childId: string, text: string) => h.orchestratorSteer({ childId, text });

export const postsWith = async (h: Pick<Waiting, "posts">, text: string) => (await h.posts()).filter((post) => post.text.includes(text));

/** The verdict of the rule `orchestrator-reply` in the policy file of the store: ASK holds each reply for the engineer. */
export function setReplyRule(store: string, verdict: "ASK" | "DENY"): void {
	const core = corePolicyData();
	editByHand(`${store}.policy.json`, { ...core, rules: core.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, verdict } : rule)) });
}
