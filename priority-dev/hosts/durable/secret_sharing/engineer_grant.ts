import type { Context } from "@earendil-works/chord/context";
import type { Message } from "@earendil-works/pi-ai";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { engineerText } from "../engineer_channels/engineer_input.ts";
import { type RepoRef, repoOf } from "../repo_workspace/repo_goal.ts";
import { readEntries } from "../telegram_delivery/engineer_message.ts";
import { secretNames } from "./secret_vault.ts";

/**
 * What the engineer gave. `turn` holds the secret names of the input that the orchestrator answers now, when the engineer typed it. `secrets` and
 * `repos` hold each name and repo of every input that he typed. No other input adds to them.
 */
export type EngineerGrant = { turn: string[]; secrets: Set<string>; repos: Set<string> };

const repoKey = ({ owner, name }: RepoRef) => `${owner}/${name.replace(/\.+$/, "")}`.toLowerCase();

/** The repos of his text. A sentence may put punctuation around a `repo:` word. */
const reposOf = (text: string) => text.split(/\s+/).flatMap((word) => repoOf(word.replace(/^[("'`[]+|[.,;:!?)"'`\]]+$/g, "")) ?? []);

/** The text of a message that the engineer typed, or undefined. */
function typedText(message: Message): string | undefined {
	if (message.role !== "user") return undefined;
	const content = typeof message.content === "string" ? message.content : message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
	return engineerText(content);
}

/** Read what the engineer gave. It reads the committed history, so a compaction of the context drops no name. */
export async function engineerGrant(harness: Harness, conversationId: ConversationId, context: Context): Promise<EngineerGrant> {
	const view = await (await harness.conversation(conversationId, context))?.context(context);
	const newest = [...(view?.messages ?? [])].reverse().find((message) => message.role === "user");
	const messages = (await readEntries(harness, String(conversationId), 0)).flatMap((entry) => entry.model ?? []);
	const typed = messages.flatMap((message) => typedText(message) ?? []);
	return {
		turn: secretNames((newest && typedText(newest)) ?? ""),
		secrets: new Set(typed.flatMap(secretNames)),
		repos: new Set(typed.flatMap(reposOf).map(repoKey)),
	};
}

/** The orchestrator model writes the task. Refuse a task that asks for a secret or a repo that the engineer did not give. */
export function checkTaskGrant(task: string, grant: EngineerGrant): void {
	const repo = repoOf(task);
	const missing = [
		...secretNames(task).filter((name) => !grant.secrets.has(name)).map((name) => `secret:${name}`),
		...(repo === undefined || grant.repos.has(repoKey(repo)) ? [] : [`repo:${repo.owner}/${repo.name}`]),
	];
	if (missing.length > 0) throw new Error(`The engineer did not give ${missing.join(" and ")}. Ask the engineer for it, or leave it out of the task.`);
}
