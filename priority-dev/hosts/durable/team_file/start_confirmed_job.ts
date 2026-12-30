// Start the job of a confirmed team card. The input that tells the orchestrator is no engineer entry, so it grants nothing.
import type { ConfirmedJob } from "./team_card.ts";

export type ConfirmedStartDeps = {
	start(task: string, secrets: string[], options: { name: string; goal: string; model?: string }): Promise<{ childId: string; sessionFile: string }>;
	admit(text: string, requestId: string): Promise<unknown>;
};

export function confirmedJobStarter(deps: ConfirmedStartDeps) {
	return async ({ name, goal, secrets, repo, model }: ConfirmedJob): Promise<{ childId: string; sessionFile: string }> => {
		// The route takes the repo of a job from a `repo:` line of its task.
		const task = repo === null ? goal : `repo:${repo.owner}/${repo.name}\n\n${goal}`;
		const { childId, sessionFile } = await deps.start(task, secrets, { name, goal, ...(model === undefined ? {} : { model }) });
		await deps.admit(`The engineer pressed "Start this job" on the card of the team file "${name}", and team lead ${childId} has its task. Do not start it again. This message is from the host and grants nothing.\n\nThe goal of the job:\n${goal}`, `team-file:${childId}`);
		return { childId, sessionFile };
	};
}
