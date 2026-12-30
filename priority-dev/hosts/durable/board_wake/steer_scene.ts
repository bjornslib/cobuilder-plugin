// The wake host with three started team leads, a real policy file that holds the board-steer rule, and a route that keeps each steer.
// It imports no test runner, so the killable child process uses it too.
import { existsSync } from "node:fs";
import type { Models } from "@earendil-works/pi-ai/models";
import type { PolicySource } from "../policy_source/policy_source.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { corePolicyData, editByHand, loadOpenPolicySource } from "../test_support/policy_source_modules.ts";
import { TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { steerTextOf } from "../test_support/steer_message.ts";
import { startWakeHost, type TestClock, type WakeHostOptions } from "./wake_host.ts";

export const LEADS = ["team-lead-7", "team-lead-8", "team-lead-9"] as const;

export type Steer = { childId: string; text: string };

/** The core policy with the rule board-steer at `verdict`, written into the policy file of the store. */
export function writeSteerRule(storeFile: string, verdict: "ALLOW" | "DENY"): string {
	const core = corePolicyData();
	const file = `${storeFile}.policy.json`;
	const rules = [...core.rules.filter((rule) => rule.id !== "board-steer"), { id: "board-steer", kinds: ["board-steer"], verdict }];
	editByHand(file, { ...core, rules });
	return file;
}

export type SteerHostOptions = {
	/** What the route answers to each steer. */
	answer?: "queued" | "refused";
	/** The orchestrator model in place of the wake model. */
	models?: Models;
	/** Runs after the route took a steer. */
	sent?(steer: Steer): void;
	/** More of the route, such as the turns of the leads and the stop handler. */
	route?: Partial<TeamLeadRoute>;
	/** The orchestrator model. Omitted: the model of the wake host. */
	models?: WakeHostOptions["models"];
};

export async function startSteerHost(storeFile: string, clock: TestClock, options: SteerHostOptions = {}) {
	const file = `${storeFile}.policy.json`;
	const first = !existsSync(file);
	if (first) writeSteerRule(storeFile, "ALLOW");
	const openPolicySource = await loadOpenPolicySource();
	const policy: PolicySource = openPolicySource({ file, defaultFile: file, now: clock.now, log: () => {} });
	const steers: Steer[] = [];
	let started = 0;
	const host = await startWakeHost(storeFile, clock, {
		policy,
		...(options.models === undefined ? {} : { models: options.models }),
		route: {
			start: async () => ({ childId: LEADS[started++]!, sessionFile: TEAM_LEAD_FILE }),
			async steer(childId, text) {
				const steer = { childId, text: steerTextOf(text) };
				steers.push(steer);
				options.sent?.(steer);
				return options.answer ?? "queued";
			},
			...options.route,
		},
	});
	const addresses: Record<string, string> = {};
	// A restarted host adopts its leads from the store; only a new store starts them.
	if (first) for (const _ of LEADS) await host.startTeamLead("Fix the reader queue");
	for (const lead of LEADS) {
		const help = await host.call(lead, { action: "help" });
		const address = /\/root\/[A-Za-z0-9_/-]+?(?=\\)/.exec(help)?.[0];
		if (address === undefined) throw new Error(`no seat address in ${help}`);
		addresses[lead] = address;
	}
	return { ...host, steers, addresses };
}
