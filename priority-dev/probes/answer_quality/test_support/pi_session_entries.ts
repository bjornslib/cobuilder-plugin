/** One line of a Pi session file, as far as the stop reader needs it. */
export type SessionEntry = {
	type?: string;
	id?: string;
	parentId?: string | null;
	name?: string;
	message?: { role?: string; content?: unknown; stopReason?: string };
};

/** A team-lead stop and the engineer's next message. The response must ask the engineer something, for example end with a question mark. */
export type PiStop = { response: string; reply: string };

/** The entries of one Pi session: a first user prompt, then each stop (an assistant turn that ends the run) followed by the engineer's reply. */
export function piSession(stops: PiStop[], prompt = "Fix the login page."): SessionEntry[] {
	const entries: SessionEntry[] = [{ type: "session", id: "s0" }];
	let parent = "s0";
	let count = 0;
	const add = (role: "user" | "assistant", text: string, stopReason?: string): void => {
		count += 1;
		const id = `e${count}`;
		entries.push({ type: "message", id, parentId: parent, message: { role, content: [{ type: "text", text }], ...(stopReason === undefined ? {} : { stopReason }) } });
		parent = id;
	};
	add("user", prompt);
	for (const stop of stops) {
		add("assistant", stop.response, "stop");
		add("user", stop.reply);
	}
	return entries;
}

/** A stop that ends without an engineer reply. */
export function piSessionEndingInStop(response: string): SessionEntry[] {
	return piSession([{ response, reply: "x" }]).slice(0, -1);
}
