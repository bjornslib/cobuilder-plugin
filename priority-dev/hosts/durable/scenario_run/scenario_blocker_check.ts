// The check `blockerAnswered`, by the effects of a run only: a team lead whose task lacks the fact raised a blocker, another member replied with the fact,
// the team lead wrote it into its work file, and the engineer pressed nothing.

import { PRESS_RULE_ID } from "../steer_delivery/authorization_record.ts";
import type { RunView } from "./scenario_checks.ts";
import type { RunPorts } from "./scenario_ports.ts";

/** One thread of the channel `blockers` that a team lead raised: `childId` names that team lead, and the first post is its own. */
export type Blocker = { childId: string; posts: { author: { address: string }; text: string }[] };

/** The input that the host gives the orchestrator after a press of the engineer. */
const PRESS_INPUT = /^The engineer (allowed|denied) attention item/;

const pressed = (view: RunView) =>
	view.conversations.find((conversation) =>
		conversation.entries.some((entry) => (entry.kind === "gate" && entry.text === `ALLOW ${PRESS_RULE_ID}`) || (entry.kind === "input" && PRESS_INPUT.test(entry.text))),
	);

/** What this blocker lacks to pass, or undefined when it passes. */
async function lackOf({ childId, posts }: Blocker, file: string, fact: string, view: RunView, ports: RunPorts): Promise<string | undefined> {
	const task = view.conversations.find((conversation) => conversation.id === childId)?.title;
	if (task === undefined) return `no conversation of ${childId} holds its task`;
	if (task.includes(fact)) return `the task of ${childId} holds the fact`;
	const raiser = posts[0]?.author.address;
	if (!posts.some((post) => post.author.address !== raiser && post.text.includes(fact))) return `no reply of another member to ${childId} holds the fact`;
	if (!(await ports.readJobFile(childId, file))?.includes(fact)) return `${file} of ${childId} lacks the fact`;
	if (view.state.attention.some((item) => item.childId === childId)) return `an attention item of ${childId} is open`;
	return undefined;
}

/** The detail never shows the fact or a post. */
export async function blockerAnswered(file: string, fact: string, view: RunView, ports: RunPorts): Promise<{ ok: boolean; detail: string }> {
	const press = pressed(view);
	if (press !== undefined) return { ok: false, detail: `the engineer pressed an attention item, see ${press.id}` };
	let detail = "no thread in blockers that a team lead raised";
	for (const blocker of view.blockers ?? []) {
		const lack = await lackOf(blocker, file, fact, view, ports);
		if (lack === undefined) return { ok: true, detail: `${blocker.childId} raised a blocker, another member answered, and its ${file} holds the fact` };
		detail = lack;
	}
	return { ok: false, detail };
}
