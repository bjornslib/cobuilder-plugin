// The grant item on Telegram: its message, its code, and `/allow <code>`, the one press that Telegram has.

import { type AttentionItem, findAttention, openAttentionItems } from "../attention_notification/attention_item.ts";
import { findHeldStart, type GrantHost, pressHeldStart } from "../goal_delivery/held_start.ts";
import { TOKEN_NAME } from "../repo_workspace/repo_git.ts";

/** The code of a grant item: its number, and the first 8 characters of its action hash. */
export const grantCode = (item: Pick<AttentionItem, "number" | "actionHash">) => `${item.number}-${item.actionHash.slice(0, 8)}`;

/** The text of the Telegram message of a grant item. Each line of the task is quoted, so none reads as a line of the host. */
export function grantText(item: AttentionItem & { grant: NonNullable<AttentionItem["grant"]> }): string {
	const { task, secrets, repo } = item.grant;
	return [
		`Grant #${item.number}: the start of a team lead needs your press (${item.level}).`,
		"Task:",
		...task.split("\n").map((line) => `> ${line}`),
		...secrets.map(({ name, namedBefore }) => `secret ${name}: ${namedBefore ? "you named it before" : "you never named it"}`),
		...(repo === null ? [] : [`repo ${repo}, with the GitHub token ${TOKEN_NAME}`]),
		`To start it, send: /allow ${grantCode(item)}`,
	].join("\n");
}

/** The code of an `/allow` message, "" when it names none, or undefined for another message. */
export function allowCodeOf(text: string): string | undefined {
	const found = /^\/allow(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(text.trim());
	return found === null ? undefined : (found[1] ?? "");
}

/** Press Allow on the open grant item of `code`. Gives the reply to the engineer, and the team lead when one started. */
export async function pressByCode(host: GrantHost, code: string): Promise<{ reply: string; childId?: string }> {
	const item = (await openAttentionItems(host.harness, host.storage)).find((open) => open.kind === "grant" && grantCode(open) === code);
	const none = { reply: `No open item has the code "${code}". Nothing started.` };
	if (item === undefined) return none;
	const outcome = await pressHeldStart(host, item.actionHash, "allow");
	if (outcome === "unknown") return none;
	if (outcome === "duplicate") return { reply: `The start of #${item.number} runs already.` };
	if (outcome === "error") {
		const why = (await findAttention(host.harness, item.actionHash))?.reason ?? "The start failed.";
		return { reply: `${why}\nThe item stays open. Send /allow ${code} to try again.` };
	}
	const childId = (await findHeldStart(host.harness, item.actionHash))?.childId;
	return { reply: `Allowed #${item.number}. Team lead ${childId} started.`, childId };
}
