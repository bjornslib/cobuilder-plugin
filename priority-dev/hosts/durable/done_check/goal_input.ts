// The words of the engineer's `Goal:` message, and which of them a start of a team lead gets (openrig-borrowings E8).
import type { Context } from "@earendil-works/chord/context";
import type { ConversationId, EntryRecord, Harness } from "@earendil-works/pi-durable";
import { ENGINEER_INPUT, isEngineerEntry, isSentByEngineer } from "../engineer_channels/engineer_input.ts";
import { entryText, turnEntries } from "../secret_sharing/engineer_grant.ts";

export type Goal = { goal: string };

/** The goal of the text of an engineer input. Only his own message counts that starts with `Goal:`, also one about a team lead. */
export function goalOfInput(input: string): Goal | undefined {
	const body = ENGINEER_INPUT.exec(input)?.[2];
	if (!body?.startsWith("Goal:")) return undefined;
	const goal = body.slice("Goal:".length).trim();
	return goal === "" ? undefined : { goal };
}

/** A host input about one team lead: its stop, or its board post. Group 1 or 2 is its id. */
const LEAD_INPUT = /^(?:<team-lead-data childId="([^"]*)">|<board-data author="([^"]*)")/;

type GoalOfLead = (childId: string) => string | undefined;

/** The goal that one input of a turn points to. A forwarded message points to none. */
function goalOfEntry(entry: EntryRecord, goalOfLead: GoalOfLead): string | undefined {
	const text = entryText(entry);
	if (isEngineerEntry(entry)) {
		const [, about, body] = ENGINEER_INPUT.exec(text) ?? [];
		if (about === undefined || body?.startsWith("Goal:")) return goalOfInput(text)?.goal;
		return goalOfLead(about);
	}
	if (isSentByEngineer(entry)) return undefined;
	const [, stopped, author] = LEAD_INPUT.exec(text) ?? [];
	const childId = stopped ?? author;
	return childId === undefined ? undefined : goalOfLead(childId);
}

/** The goal of a team lead that starts in the running turn: the one goal that its inputs point to. Two different goals give none. */
export async function goalOfTurn(harness: Harness, conversationId: ConversationId, context: Context, goalOfLead: GoalOfLead): Promise<string | undefined> {
	const goals = new Set((await turnEntries(harness, conversationId, context)).flatMap((entry) => (entry === undefined ? [] : (goalOfEntry(entry, goalOfLead) ?? []))));
	return goals.size === 1 ? [...goals][0] : undefined;
}
