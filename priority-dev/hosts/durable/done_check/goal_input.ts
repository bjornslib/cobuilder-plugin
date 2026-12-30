// The words and the check of the engineer's `Goal:` message, and which of them a start of a team lead gets (openrig-borrowings E8).
import type { Context } from "@earendil-works/chord/context";
import type { ConversationId, EntryRecord, Harness } from "@earendil-works/pi-durable";
import { ENGINEER_INPUT, isEngineerEntry, isSentByEngineer } from "../engineer_channels/engineer_input.ts";
import { entryText, turnEntries } from "../secret_sharing/engineer_grant.ts";

/** `goal` holds his words, with its `Check:` line. `check` is the command of that line. */
export type Goal = { goal: string; check?: string };

export type GoalLead = { childId: string; goal?: string | undefined; check?: string | undefined };

/** A line that names the command of the check. `Check:` counts only at the start of a line. */
const CHECK_LINE = /^Check:(.*)$/;

/** The goal of the text of an engineer input. Only his own message counts that starts with `Goal:`, also one about a team lead. */
export function goalOfInput(input: string): Goal | undefined {
	const body = ENGINEER_INPUT.exec(input)?.[2];
	if (!body?.startsWith("Goal:")) return undefined;
	const checks = body.split(/\r?\n/).flatMap((line) => CHECK_LINE.exec(line)?.[1]?.trim() ?? []);
	if (checks.length > 1) throw new Error("The goal has two Check: lines, so no team lead started. Name one check in one Check: line.");
	if (checks[0] === "") throw new Error("The Check: line of the goal names no command, so no team lead started.");
	const goal = body.slice("Goal:".length).trim();
	if (goal === "") return undefined;
	return checks[0] === undefined ? { goal } : { goal, check: checks[0] };
}

/** A host input about one team lead: its stop, or its board post. Group 1 or 2 is its id. */
const LEAD_INPUT = /^(?:<team-lead-data childId="([^"]*)">|<board-data author="([^"]*)")/;

function goalOfLead(childId: string | undefined, leads: GoalLead[]): Goal | undefined {
	const lead = leads.find((lead) => lead.childId === childId);
	if (lead?.goal === undefined) return undefined;
	return lead.check === undefined ? { goal: lead.goal } : { goal: lead.goal, check: lead.check };
}

/** The goal that one input of a turn points to: a `Goal:` message of the engineer, or the team lead that the input is about. */
function goalOfText(text: string, leads: GoalLead[]): Goal | undefined {
	const [, about, body] = ENGINEER_INPUT.exec(text) ?? [];
	if (body !== undefined && (about === undefined || body.startsWith("Goal:"))) return goalOfInput(text);
	const [, stopped, author] = LEAD_INPUT.exec(text) ?? [];
	return goalOfLead(about ?? stopped ?? author, leads);
}

/** The goal of a start from the inputs of its turn: the one goal that they point to. Two different goals fail the start. */
export function goalForStart(inputs: string[], leads: GoalLead[]): Goal | undefined {
	const goals = new Map(inputs.flatMap((input) => goalOfText(input, leads) ?? []).map((goal) => [JSON.stringify([goal.goal, goal.check]), goal]));
	if (goals.size > 1) throw new Error("This turn points to two different goals, so no team lead started. Start one job for each goal.");
	return goals.values().next().value;
}

/** An input that can name a goal: the engineer's own message, or a team lead input of the host. A forwarded message is neither. */
function isGoalInput(entry: EntryRecord): boolean {
	const text = entryText(entry);
	if (isEngineerEntry(entry)) return ENGINEER_INPUT.test(text);
	return !isSentByEngineer(entry) && LEAD_INPUT.test(text);
}

/** The goal of a team lead that starts in the running turn. */
export async function goalOfTurn(harness: Harness, conversationId: ConversationId, context: Context, leads: GoalLead[]): Promise<Goal | undefined> {
	const inputs = (await turnEntries(harness, conversationId, context)).flatMap((entry) => (entry !== undefined && isGoalInput(entry) ? [entryText(entry)] : []));
	return goalForStart(inputs, leads);
}
