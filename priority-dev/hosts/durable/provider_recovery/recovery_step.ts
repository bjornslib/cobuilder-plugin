// What the host does after the model provider ended a turn of a team lead: wait and try again, go to the next model, or ask the engineer.
import type { ProviderFailureKind } from "../coding_harness/coding_harness.ts";
import { modelRef } from "../conversation_host/orchestrator_model.ts";

/** The waits before each new try on one model. Pi already tried 3 times within seconds, so the first wait is long enough for a limit that counts by the minute. */
export const RETRY_WAITS_MS: readonly number[] = [60_000, 2 * 60_000, 5 * 60_000];

export type RecoveryStep = { do: "wait"; ms: number } | { do: "switch"; model: string } | { do: "ask" };

/** `failures`: the failed turns in a row on `model`, with this one. `tried`: the models that this recovery gave up on. `models`: the model of the role, then its fallbacks in order. */
export type RecoveryFacts = { kind: ProviderFailureKind; failures: number; model: string; tried: readonly string[]; models: readonly string[] };

/** These pass by themselves. A new try on the same model cannot help the others. */
const PASSES: ReadonlySet<ProviderFailureKind> = new Set(["rate limit", "unavailable"]);
/** These hold for the account, so each model of the provider would fail too. */
const WHOLE_PROVIDER: ReadonlySet<ProviderFailureKind> = new Set(["no credit", "key refused"]);

export function recoveryStep({ kind, failures, model, tried, models }: RecoveryFacts): RecoveryStep {
	const ms = PASSES.has(kind) ? RETRY_WAITS_MS[failures - 1] : undefined;
	if (ms !== undefined) return { do: "wait", ms };
	const { provider } = modelRef(model);
	const next = models.find((candidate) => candidate !== model && !tried.includes(candidate) && !(WHOLE_PROVIDER.has(kind) && modelRef(candidate).provider === provider));
	return next === undefined ? { do: "ask" } : { do: "switch", model: next };
}
