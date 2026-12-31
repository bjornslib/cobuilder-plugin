/** What the host knows of one team lead. `since` of an activity is the time of its newest change. */
export type TeamLeadStatusFacts = {
	activity?: { live: boolean; busy: boolean; since?: number };
	/** The time of the newest stop that the host read, or undefined when none was read. */
	stopAt?: number;
	/** True when the read of the newest stop failed. */
	stopFailed: boolean;
	/** True when the model provider ended the newest turn. */
	providerFailed?: boolean;
	/** True when the newest Reading says done. */
	done: boolean;
};

export type TeamLeadStatus = { status: string; since: number | null };

/** The status of a team lead. The rules run in order, and the first one that applies decides. */
export function teamLeadStatus(facts: TeamLeadStatusFacts): TeamLeadStatus {
	const { activity, stopAt, stopFailed, providerFailed, done } = facts;
	if (activity === undefined) return { status: "unknown", since: null };
	const since = activity.since ?? null;
	if (activity.live && activity.busy) return { status: "working", since };
	if (providerFailed) return { status: "provider failed", since: stopAt ?? null };
	if (stopFailed) return { status: "unknown", since: null };
	if (activity.live && stopAt !== undefined && activity.since !== undefined && activity.since > stopAt) {
		return { status: "stopped", since: activity.since };
	}
	if (done && stopAt !== undefined) return { status: "done", since: stopAt };
	if (!activity.live) return { status: "lost link", since: since ?? stopAt ?? null };
	if (stopAt === undefined) return { status: "unknown", since: null };
	return { status: "stopped", since: stopAt };
}
