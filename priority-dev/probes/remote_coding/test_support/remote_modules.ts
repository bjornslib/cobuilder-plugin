import type { RemoteExecutionEnv } from "@earendil-works/pi-env";
import { expect } from "vitest";

/** The pinned contract of durable_lead_remote_tools.ts. It builds the env of a Durable team lead for one machine, and opens no connection. */
export type RemoteEnv = (machine: { host: string; user: string }) => RemoteExecutionEnv;

/** What a run of the probe shows, as link_drop_check.ts reads it from the run log. */
export type RunVerdict = {
	shellToolRan: boolean;
	fileEdited: boolean;
	linkDropOutcome: "killed" | "survived" | "not_observed";
	/** The seconds after the link drop at which the check read the remote `sleep 60`. It is null when the outcome is not_observed. */
	linkDropSeconds: number | null;
};

/** The pinned contract of link_drop_check.ts: it reads the log lines of one probe run. */
export type JudgeRunLog = (lines: string[]) => RunVerdict;

export async function exportOf<T>(specifier: string, name: string): Promise<T> {
	// A variable specifier keeps a missing module a failing assertion, not an import error.
	const loaded: Record<string, unknown> = await import(/* @vite-ignore */ specifier).catch((error: unknown) => {
		if (/Cannot find module|Failed to load url|Failed to resolve/i.test(String(error))) return {};
		throw error;
	});
	expect(typeof loaded[name], `${specifier} must export ${name}`).toBe("function");
	return loaded[name] as T;
}

export const loadRemoteEnv = () => exportOf<RemoteEnv>("../durable_lead_remote_tools.ts", "remoteEnv");
export const loadJudgeRunLog = () => exportOf<JudgeRunLog>("../link_drop_check.ts", "judgeRunLog");
