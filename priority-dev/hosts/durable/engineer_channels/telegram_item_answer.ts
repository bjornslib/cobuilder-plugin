// `#N words` on Telegram: the answer of the engineer to the question item N.
import { openQuestion } from "../attention_notification/open_ask.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { inertText } from "./inert_text.ts";
import { TELEGRAM_INTRO } from "./telegram_channel.ts";

const ANSWER = /^#(\d+)\s+([\s\S]*\S)/;

/**
 * The content for the orchestrator of a typed `#N words` message, and the item that it answers. Undefined: the message answers no open question.
 * A model wrote the item text, so it is made inert: only the words of the engineer can grant.
 */
export async function itemAnswer(host: Pick<OversightHost, "harness" | "storage">, text: string): Promise<{ content: string; words: string; actionHash: string } | undefined> {
	const found = ANSWER.exec(text);
	const item = found === null ? undefined : await openQuestion(host.harness, host.storage, Number(found[1]));
	if (found === null || item === undefined) return undefined;
	const about = item.childId === undefined ? "" : ` about team lead ${inertText(item.childId).replace(/\s+/g, " ")}`;
	return { content: `${TELEGRAM_INTRO}${about}: About attention item #${item.number} (the question "${inertText(item.text ?? "")}"): ${found[2]}`, words: found[2]!, actionHash: item.actionHash };
}
