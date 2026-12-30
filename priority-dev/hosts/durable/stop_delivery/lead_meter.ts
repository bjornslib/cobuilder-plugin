// What one team lead process does, and the figures that the host asks it for.
import type { LeadSignal } from "../coding_harness/coding_harness.ts";
import type { LeadProcess } from "../team_lead_machine/team_lead_machine.ts";
import type { LeadActivity, LeadStats } from "./team_lead_route.ts";

/** A process that answers no stats line in this time gives no figures. */
const STATS_TIMEOUT_MS = 60_000;

export type LeadMeter = {
	activity(): LeadActivity;
	/** A new process of the lead runs. */
	opened(): void;
	/** The process of the lead ended, or another one replaces it. */
	gone(): void;
	signal(signal: LeadSignal): void;
	/** Write `line` to `process`, and answer with the figures of its `stats` signal, or null when none comes. */
	ask(process: LeadProcess | undefined, line: string): Promise<LeadStats | null>;
};

export function leadMeter(): LeadMeter {
	let now: LeadActivity = { live: false, busy: false };
	const waiting: ((stats: LeadStats | null) => void)[] = [];
	const change = (live: boolean, busy: boolean) => (now = { live, busy, since: Date.now() });
	return {
		activity: () => now,
		opened: () => void change(true, false),
		gone() {
			if (now.live) change(false, false);
			for (const answer of waiting.splice(0)) answer(null);
		},
		signal(signal) {
			if (signal.kind === "run_started") change(true, true);
			else if (signal.kind === "stopped") change(true, false);
			else if (signal.kind === "stats") waiting.shift()?.({ percent: signal.percent, window: signal.window, cost: signal.cost });
		},
		ask(process, line) {
			if (process === undefined) return Promise.resolve(null);
			const { promise, resolve } = Promise.withResolvers<LeadStats | null>();
			const answer = (stats: LeadStats | null) => {
				clearTimeout(timer);
				resolve(stats);
			};
			const timer = setTimeout(() => {
				waiting.splice(waiting.indexOf(answer), 1);
				resolve(null);
			}, STATS_TIMEOUT_MS);
			waiting.push(answer);
			process.write(line);
			return promise;
		},
	};
}
