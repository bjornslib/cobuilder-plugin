import { exportOf } from "./host_modules.ts";
import type { OversightHost } from "./oversight_modules.ts";

/**
 * The pinned contract of engineer_channels/engineer_press.ts (slice 16, attempt 2): the press of the engineer on one open attention item.
 *
 * `pressItem(host, actionHash, decision)` finds the open attention item of `actionHash` in the store of `host` (the host that `startOversightHost` gives).
 *   - "allow": `steerTeamLead` with the call { childId, text: item.text, followsD1: false, readingHash: item.readingHash } and a gate that says ALLOW
 *     with ruleId `PRESS_RULE_ID`, the action hash of the item, and its readingHash. The stale-Reading check and the sent-once check still run.
 *     On "sent" or "duplicate": the item closes, and one host input with the request id `press:<actionHash>:allow` tells the orchestrator that
 *     the engineer allowed item #<number>. On "stale": the item stays open, and the result is "stale".
 *   - "deny": nothing goes to the team lead. The item closes, and one host input with the request id `press:<actionHash>:deny` tells the
 *     orchestrator that the engineer denied item #<number>. The result is "denied".
 *   - An action hash with no open item: nothing is sent, nothing is admitted, and the result is "unknown".
 *   - "allow" for a team lead with no process starts it again just before the send (slice 36). A failed restart or a refused send gives
 *     "error": the item stays open, and nobody is told.
 */
export type PressDecision = "allow" | "deny";
export type PressOutcome = "sent" | "duplicate" | "stale" | "denied" | "unknown" | "error";
export type PressItem = (host: OversightHost, actionHash: string, decision: PressDecision) => Promise<PressOutcome>;

export const PRESS_RULE_ID = "engineer-press";

export const pressRequestId = (actionHash: string, decision: PressDecision) => `press:${actionHash}:${decision}`;

export const loadPressItem = () => exportOf<PressItem>("../engineer_channels/engineer_press.ts", "pressItem");
