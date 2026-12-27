import type { Context } from "@earendil-works/chord/context";
import { type ConversationId, type EntryRecord, type Harness, LiveDoc } from "@earendil-works/pi-durable";
import { ENGINEER_INPUT, isEngineerEntry } from "../engineer_channels/engineer_input.ts";
import { type RepoRef, repoOf } from "../repo_workspace/repo_goal.ts";
import { readEntries } from "../telegram_delivery/engineer_message.ts";
import { secretNames } from "./secret_vault.ts";

/**
 * What the engineer gave. `typed` says that he started the running turn, and `turn` holds the secret names of that input. `secrets` and `repos` hold
 * each name and repo of every input that he typed. No other input adds to them.
 */
export type EngineerGrant = { typed: boolean; turn: string[]; secrets: Set<string>; repos: Set<string> };

const repoKey = ({ owner, name }: RepoRef) => `${owner}/${name}`.toLowerCase();

const REPO_WORD = /(?<![A-Za-z0-9])(_?)repo:([A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*)/g;

/** The repos that a text of the engineer names, also inside quotes, brackets, or the marks of bold and italic text. */
export const reposIn = (text: string): RepoRef[] =>
	[...text.matchAll(REPO_WORD)].flatMap(([, italic, path]) => repoOf(`repo:${italic ? path!.replace(/_+$/, "") : path}`) ?? []);

/** The words that the engineer typed in an entry, or "" for an entry that is not his. */
function typedText(entry: EntryRecord): string {
	if (!isEngineerEntry(entry)) return "";
	const content = entry.model?.[0]?.content ?? "";
	const text = typeof content === "string" ? content : content.map((block) => (block.type === "text" ? block.text : "")).join("");
	return ENGINEER_INPUT.exec(text)?.[2] ?? "";
}

/** The entries of the inputs that started the running turn, when each one is an input of the engineer. Else none. */
async function typedTurn(harness: Harness, conversationId: ConversationId, entries: EntryRecord[], context: Context): Promise<EntryRecord[]> {
	const inputs = (await harness.snapshot(LiveDoc, conversationId, context))?.run?.inputs ?? [];
	const placed = await Promise.all(inputs.map(async (id) => (await (await harness.submission(id, context))?.status(context))?.entry));
	const turn = placed.map((entryId) => entries.find((entry) => entry.id === entryId));
	return turn.every((entry) => entry !== undefined && isEngineerEntry(entry)) ? (turn as EntryRecord[]) : [];
}

/** Read what the engineer gave. It reads the committed history, so a compaction of the context drops no name. */
export async function engineerGrant(harness: Harness, conversationId: ConversationId, context: Context): Promise<EngineerGrant> {
	const entries = await readEntries(harness, String(conversationId), 0);
	const turn = await typedTurn(harness, conversationId, entries, context);
	const typed = entries.map(typedText);
	return {
		typed: turn.length > 0,
		turn: [...new Set(turn.map(typedText).flatMap(secretNames))],
		secrets: new Set(typed.flatMap(secretNames)),
		repos: new Set(typed.flatMap(reposIn).map(repoKey)),
	};
}

/**
 * The orchestrator model writes the task. A new team lead gets a secret or a repo only in a turn that the engineer started, and only one that he gave.
 * So a board post or a stop cannot put a name that he gave earlier to a new use.
 */
export function checkTaskGrant(task: string, grant: EngineerGrant): void {
	const repo = repoOf(task);
	const names = secretNames(task);
	const asked = [...names.map((name) => `secret:${name}`), ...(repo === undefined ? [] : [`repo:${repo.owner}/${repo.name}`])];
	if (asked.length === 0) return;
	if (!grant.typed) throw new Error(`The engineer did not start this turn, so a new team lead gets no ${asked.join(" and no ")}. Ask the engineer, or leave it out of the task.`);
	const missing = [
		...names.filter((name) => !grant.secrets.has(name)).map((name) => `secret:${name}`),
		...(repo === undefined || grant.repos.has(repoKey(repo)) ? [] : [`repo:${repo.owner}/${repo.name}`]),
	];
	if (missing.length > 0) throw new Error(`The engineer did not give ${missing.join(" and ")}. Ask the engineer for it, or leave it out of the task.`);
}
