// A silent stop: a team lead that sits idle with work open, and that nothing else asks the engineer about.

export const SILENT_MS = 30 * 60_000;

/**
 * What decides for one team lead. `idleSince` is the time of its newest stop (ms since the epoch), the end of its turn. `live`: the stop is of
 * this host run. `reported`: that stop gave its item already.
 */
export type SilentFacts = { childId: string; idleSince?: number; live: boolean; ended: boolean; turnRunning: boolean; done: boolean; checking: boolean; reported: boolean };

/** The team leads whose newest stop is silent and not yet reported, in the order of `leads`. */
export function silentLeads(leads: SilentFacts[], withOpenItem: Set<string>, now: number): string[] {
	const isSilent = ({ childId, idleSince, live, ended, turnRunning, done, checking, reported }: SilentFacts) =>
		idleSince !== undefined && now - idleSince >= SILENT_MS && live && !ended && !turnRunning && !done && !checking && !reported && !withOpenItem.has(childId);
	return leads.filter(isSilent).map((lead) => lead.childId);
}
