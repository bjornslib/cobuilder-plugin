import { exportOf } from "./host_modules.ts";

/**
 * The pinned contract of goal_delivery/ (slice 22, a goal reaches success).
 *
 * start_team_lead_tool.ts: the oversight host offers the orchestrator the Durable tool `start_team_lead` { task }. It starts a team lead on the same path
 * as `host.startTeamLead(task)`: `route.start(task)`, then the host keeps the transcript ref and lists the team lead with its task in `teamLeads()`.
 * The result is one quoted data block (escaped as team_lead_data_quote.ts escapes) that names the new childId. A route that throws gives a stated
 * failure as the result, not a tool error. A repeat call with the same task in the same orchestrator conversation starts nothing new.
 *
 * goal_run_log.ts: `goalRunLog(storeFile)` reads the Durable store of the host, read-only, as `runLog` does:
 *   - steers: one entry for each sent steer (an authorization record with sentAt set), in send order: `time` is sentAt.
 *   - presses: the sent steers with the rule `engineer-press`.
 *   - engineerAnswers: the inputs of the engineer from the web page (request id `web:...`) after the first one, which holds the goal.
 *   - teamLeads: the team leads that the orchestrator started with `start_team_lead`.
 */
export type GoalSteer = { time: number; childId: string; ruleId: string; followsD1: boolean };

export type GoalRunLog = { steers: GoalSteer[]; presses: number; engineerAnswers: number; teamLeads: number };

export const loadGoalRunLog = () => exportOf<(storeFile: string) => GoalRunLog>("../goal_delivery/goal_run_log.ts", "goalRunLog");
