import type { Context } from "@earendil-works/chord/context";
import { type ConversationId, type EntryRecord, type Harness, LiveDoc } from "@earendil-works/pi-durable";
import { ENGINEER_INPUT, isEngineerEntry } from "../engineer_channels/engineer_input.ts";
import { type RepoRef, repoKey, repoOf, reposNamed } from "../repo_workspace/repo_goal.ts";
import { readEntries } from "../telegram_delivery/engineer_message.ts";
import { secretNames } from "./secret_vault.ts";

/**
 * What the engineer gave. `typed` says that he started the running turn. `secrets` and `repos` hold the names of the inputs that started it, and
 * nothing when he did not. `named` holds each secret name and `owner/name` repo of every input that he typed, and grants nothing.
 */
export type EngineerGrant = { typed: boolean; secrets: string[]; repos: Set<string>; named: Set<string> };

/** What a task asks for and the grant does not hold. */
export type Missing = { secrets: string[]; repo: RepoRef | null };

const REPO_WORD = /(?<![A-Za-z0-9])(_?)repo:([A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*)/g;

/** The repos that a text of the engineer names, also inside quotes, brackets, or the marks of bold and italic text. */
export const reposIn = (text: string): RepoRef[] =>
	[...text.matchAll(REPO_WORD)].flatMap(([, italic, path]) => repoOf(`repo:${italic ? path!.replace(/_+$/, "") : path}`) ?? []);

/** The head of an answer on an attention item. The page quotes model text there, so he typed no name in it. Greedy: it can only cut more. */
const ANSWER_HEAD = /^About attention item #\d+ \([\s\S]*"\): /;

/** The text of an input entry. */
export function entryText(entry: EntryRecord): string {
	const content = entry.model?.[0]?.content ?? "";
	return typeof content === "string" ? content : content.map((block) => (block.type === "text" ? block.text : "")).join("");
}

/** The words that the engineer typed in an entry, or "" for an entry that is not his. */
const typedText = (entry: EntryRecord): string => (isEngineerEntry(entry) ? (ENGINEER_INPUT.exec(entryText(entry))?.[2] ?? "").replace(ANSWER_HEAD, "") : "");

/** The entry of each input that started the running turn. */
export async function turnEntries(harness: Harness, conversationId: ConversationId, context: Context, entries?: EntryRecord[]): Promise<(EntryRecord | undefined)[]> {
	const known = entries ?? (await readEntries(harness, String(conversationId), 0));
	const inputs = (await harness.snapshot(LiveDoc, conversationId, context))?.run?.inputs ?? [];
	const placed = await Promise.all(inputs.map(async (id) => (await (await harness.submission(id, context))?.status(context))?.entry));
	return placed.map((entryId) => known.find((entry) => entry.id === entryId));
}

/** The entries of the inputs that started the running turn, when each one is an input of the engineer. Else none. */
async function typedTurn(harness: Harness, conversationId: ConversationId, entries: EntryRecord[], context: Context): Promise<EntryRecord[]> {
	const turn = await turnEntries(harness, conversationId, context, entries);
	return turn.every((entry) => entry !== undefined && isEngineerEntry(entry)) ? (turn as EntryRecord[]) : [];
}

/** The keys of the repos that texts of the engineer give: each `repo:` word, and each repo of the map that they name. */
const repoKeys = (texts: string[], mapped: ReadonlyMap<string, unknown>) => [
	...texts.flatMap(reposIn).map(repoKey),
	...texts.flatMap(reposNamed).map(repoKey).filter((key) => mapped.has(key)),
];

/** Read what the engineer gave. It reads the committed history, so a compaction of the context drops no name. `mapped`: the keys of `repo_access`. */
export async function engineerGrant(harness: Harness, conversationId: ConversationId, context: Context, mapped: ReadonlyMap<string, unknown>): Promise<EngineerGrant> {
	const entries = await readEntries(harness, String(conversationId), 0);
	const turn = await typedTurn(harness, conversationId, entries, context);
	const starting = turn.map(typedText);
	const all = entries.map(typedText);
	return {
		typed: turn.length > 0,
		secrets: [...new Set(starting.flatMap(secretNames))],
		repos: new Set(repoKeys(starting, mapped)),
		named: new Set([...all.flatMap(secretNames), ...repoKeys(all, mapped)]),
	};
}

/**
 * The orchestrator model writes the task. A new team lead gets a secret or a repo only when the message that started the turn names it.
 * So a board post, a stop, or a tool result cannot put a name that the engineer gave earlier to a new use.
 */
export function missingGrant(task: string, grant: EngineerGrant): Missing | null {
	const asked = repoOf(task);
	const secrets = secretNames(task).filter((name) => !grant.secrets.includes(name));
	const repo = asked === undefined || grant.repos.has(repoKey(asked)) ? null : asked;
	return secrets.length === 0 && repo === null ? null : { secrets, repo };
}

/** Why a start with a missing grant is refused. */
export function refusalOf({ secrets, repo }: Missing, { typed }: EngineerGrant): string {
	const names = [...secrets.map((name) => `secret:${name}`), ...(repo === null ? [] : [`repo:${repo.owner}/${repo.name}`])];
	const ways = repo === null ? "" : ` For the repo ${repo.owner}/${repo.name}, the engineer names repo:${repo.owner}/${repo.name} in his message, or adds it to repo_access of the config file and names it in his message.`;
	if (!typed) return `The engineer did not start this turn, so a new team lead gets no ${names.join(" and no ")}. Ask the engineer, or leave it out of the task.${ways}`;
	return `The engineer did not give ${names.join(" and ")} in the message that started this turn. Ask the engineer for it, or leave it out of the task.${ways}`;
}
