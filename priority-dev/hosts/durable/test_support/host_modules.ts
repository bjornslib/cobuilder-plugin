import type { Models } from "@earendil-works/pi-ai/models";
import type { Harness } from "@earendil-works/pi-durable";
import { expect } from "vitest";

/** The pinned contract of conversation_host/orchestrator_host.ts. `models` is a test seam: omitted, the host builds its own. */
export type StartHost = (opts: {
	storeFile: string;
	model: string;
	models?: Models;
}) => Promise<{ harness: Harness; orchestratorId: string }>;

/** The pinned contract of conversation_host/host_input.ts. */
export type AdmitHostInput = (
	harness: Harness,
	orchestratorId: string,
	text: string,
	requestId: string,
) => Promise<void>;

export async function exportOf<T>(specifier: string, name: string): Promise<T> {
	// A variable specifier keeps a missing module a failing assertion, not an import error.
	const loaded: Record<string, unknown> = await import(/* @vite-ignore */ specifier).catch((error: unknown) => {
		if (/Cannot find module|Failed to load url|Failed to resolve/i.test(String(error))) return {};
		throw error;
	});
	expect(typeof loaded[name], `${specifier} must export ${name}`).toBe("function");
	return loaded[name] as T;
}

export const loadStartHost = () => exportOf<StartHost>("../conversation_host/orchestrator_host.ts", "startHost");
export const loadAdmitHostInput = () => exportOf<AdmitHostInput>("../conversation_host/host_input.ts", "admitHostInput");

/** The pinned contract of waiting_work_report/waiting_work_report.ts. It runs synchronously and opens the store read-only. */
export type WaitingWorkReport = (storeFile: string) => {
	conversations: { id: string; role: string; busy: boolean }[];
	pendingSteers: object[];
	attention: object[];
};

export const loadWaitingWorkReport = () =>
	exportOf<WaitingWorkReport>("../waiting_work_report/waiting_work_report.ts", "waitingWorkReport");
