import { expect } from "vitest";
import type { OpenBoardFamilyHost } from "../board_family_contract.ts";
import type { RunSeatPost } from "../board_runs/seat_post_run.ts";

export async function exportOf<T>(specifier: string, name: string): Promise<T> {
	// A variable specifier keeps a missing module a failing assertion, not an import error.
	const loaded: Record<string, unknown> = await import(/* @vite-ignore */ specifier).catch((error: unknown) => {
		if (/Cannot find module|Failed to load url|Failed to resolve/i.test(String(error))) return {};
		throw error;
	});
	expect(typeof loaded[name], `${specifier} must export ${name}`).toBe("function");
	return loaded[name] as T;
}

export const loadOpenBoardFamilyHost = () => exportOf<OpenBoardFamilyHost>("../board_family_host.ts", "openBoardFamilyHost");
export const loadRunSeatPost = () => exportOf<RunSeatPost>("../board_runs/seat_post_run.ts", "runSeatPost");