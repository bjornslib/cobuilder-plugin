import { TELEGRAM_INTRO } from "./telegram_channel.ts";
import { WEB_ANSWER_INTRO } from "./web_channel.ts";

/** An input that the engineer typed: a web answer or a Telegram message. Group 1 names the team lead that it is about, and group 2 is his text. */
export const ENGINEER_INPUT = new RegExp(`^(?:${WEB_ANSWER_INTRO}|${TELEGRAM_INTRO})(?: about team lead (.+?))?: ([\\s\\S]*)$`);

/** The text that the engineer typed, or undefined for each other input of the orchestrator. */
export const engineerText = (content: string): string | undefined => ENGINEER_INPUT.exec(content)?.[2];
