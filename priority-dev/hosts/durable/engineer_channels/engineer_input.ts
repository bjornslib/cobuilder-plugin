import type { EntryRecord } from "@earendil-works/pi-durable";
import { TELEGRAM_INTRO } from "./telegram_channel.ts";
import { WEB_ANSWER_INTRO } from "./web_channel.ts";

/** An input that the engineer typed: a web answer or a Telegram message. Group 1 names the team lead that it is about, and group 2 is his text. */
export const ENGINEER_INPUT = new RegExp(`^(?:${WEB_ANSWER_INTRO}|${TELEGRAM_INTRO})(?: about team lead (.+?))?: ([\\s\\S]*)$`);

/** The start of what a page answer puts before the words of the engineer. */
const ITEM_QUOTE = /^About attention item #\d+ \(the question "/;
/** The end of that quote. The question and his words can hold these marks too. */
const QUOTE_END = '"): ';

/**
 * The words that he typed in a web answer to the question item `question`, for its record. The page quotes the question before them, so as many
 * ends of a quote as the question holds, and the one that closes it, belong to the page.
 */
export function answerWords(content: string, question: string): string {
	const typed = ENGINEER_INPUT.exec(content)?.[2] ?? content;
	if (!ITEM_QUOTE.test(typed)) return typed;
	return typed.split(QUOTE_END).slice(question.split(QUOTE_END).length).join(QUOTE_END);
}

/**
 * The entry that an input of the engineer is placed as. Only the web gateway, the Telegram gateway, and a replay of one of his inputs place it, so no
 * text of an input can make it look like his.
 */
export const ENGINEER_ENTRY = { kind: "priority.engineer_input" };

export const isEngineerEntry = (entry: EntryRecord): boolean => entry.kind === ENGINEER_ENTRY.kind;

/** The entry of a forwarded or bot message that he sent on. His activity and the turn it opens count, and it grants nothing. */
export const FORWARDED_ENTRY = { kind: "priority.forwarded_input" };

/** An entry of a message that the engineer sent, typed or not. */
export const isSentByEngineer = (entry: EntryRecord): boolean => isEngineerEntry(entry) || entry.kind === FORWARDED_ENTRY.kind;
