// The sleep rule of ADR-0057: whether the team needs the machine at this moment.

/** What the host knows of its work. Times are ms since the epoch. `newestWaitSince` is the start of the youngest wait on the engineer. */
export type WorkSigns = { turnRunning: boolean; orchestratorBusy: boolean; newestWaitSince?: number; lastWorkAt: number };

/** How long the machine stays after the last work, and how long a wait on the engineer keeps it. */
export type AwakeLimits = { afterWorkMs: number; whileWaitingMs: number };

export function mustStayAwake(signs: WorkSigns, now: number, limits: AwakeLimits): boolean {
	if (signs.turnRunning || signs.orchestratorBusy) return true;
	if (signs.newestWaitSince !== undefined && now - signs.newestWaitSince < limits.whileWaitingMs) return true;
	return now - signs.lastWorkAt < limits.afterWorkMs;
}
