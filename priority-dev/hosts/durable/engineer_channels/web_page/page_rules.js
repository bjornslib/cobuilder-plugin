// The pure rules of the page: the link to the host, the outbox of the engineer, and the order of the work that waits. The page gives the clock and the ids.

// The link to the host (interaction design P11, section 7.1).

/** How often the page asks the host for its state while the host is on. */
export const POLL_MS = 2_000;
/** --hold-heartbeat: with no answer for this long, the host reads as down. */
export const HEARTBEAT_MS = 15_000;
/** The waits between reconnect tries while the host is down: 1, 2, 4, 8, 16, then 30 s (--hold-retry-max). */
export const RETRY_WAITS_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];
/** --hold-ack: how long "Back online" shows. */
export const ACK_MS = 1_800;
/** --hold-send-timeout: the wait for the host to confirm a send. */
export const SEND_TIMEOUT_MS = 10_000;
/** --hold-long-timeout: the wait for a settings save, which asks a model list. */
export const LONG_TIMEOUT_MS = 90_000;

/**
 * The status of the link: "connecting" until the first answer, "on" while an answer came within the heartbeat, and "down" after it.
 * `lastAnswerAt` is null before the first answer; then the heartbeat counts from `openedAt`.
 */
export function linkStatus({ openedAt, lastAnswerAt, now }) {
	const since = lastAnswerAt ?? openedAt;
	if (now - since >= HEARTBEAT_MS) return "down";
	return lastAnswerAt === null ? "connecting" : "on";
}

/** The wait before reconnect try `tries` (0 for the first try after the host went down). */
export function retryWait(tries) {
	return RETRY_WAITS_MS[Math.min(tries, RETRY_WAITS_MS.length - 1)];
}

// The messages of the engineer that the host has not confirmed yet (interaction design P12, section 7.4).

/**
 * An outbox. `add` gives a new message a new request id; `retry` keeps the request id, so the host admits one input for a message that it
 * already got. A message is "sending" until `confirm` removes it or `fail` marks it "failed"; `discard` drops a failed message.
 */
export function createOutbox(newRequestId) {
	const messages = [];
	const find = (requestId) => messages.find((message) => message.requestId === requestId);
	return {
		add(text, about, now) {
			const message = { requestId: newRequestId(), text, about, sentAt: now, status: "sending" };
			messages.push(message);
			return message;
		},
		retry(requestId, now) {
			const message = find(requestId);
			if (message === undefined) return undefined;
			Object.assign(message, { status: "sending", sentAt: now });
			return message;
		},
		fail(requestId) {
			const message = find(requestId);
			if (message !== undefined) message.status = "failed";
		},
		confirm(requestId) {
			const at = messages.findIndex((message) => message.requestId === requestId);
			if (at !== -1) messages.splice(at, 1);
		},
		discard(requestId) {
			const at = messages.findIndex((message) => message.requestId === requestId && message.status === "failed");
			if (at !== -1) messages.splice(at, 1);
		},
		messages: () => [...messages],
	};
}

// The order of the work that waits for the engineer (interaction design P5, P7, and section 2.3).

const LEVEL_RANK = { N0: 0, N1: 1, N2: 2 };
const STATUS_RANK = { "provider failed": 0, stopped: 0, working: 1, "lost link": 2, unknown: 3, done: 4 };

/** Attention items: level N0, then N1, then N2, then the oldest first. */
export function orderItems(items) {
	return [...items].sort((a, b) => (LEVEL_RANK[a.level] ?? 3) - (LEVEL_RANK[b.level] ?? 3) || a.time - b.time);
}

/** Team leads: with open items, then stopped, working, lost link, unknown, done, then the newest activity first. */
export function orderTeamLeads(teamLeads) {
	const rank = (lead) => (lead.openItems > 0 ? -1 : (STATUS_RANK[lead.status] ?? STATUS_RANK.unknown));
	return [...teamLeads].sort((a, b) => rank(a) - rank(b) || (b.lastActivity ?? 0) - (a.lastActivity ?? 0));
}

/** The team lead that the page selects first: the most open items, then the newest activity. Undefined with no team lead. */
export function firstTeamLead(teamLeads) {
	return [...teamLeads].sort((a, b) => b.openItems - a.openItems || (b.lastActivity ?? 0) - (a.lastActivity ?? 0))[0];
}

/** How the reading of a stop stands, in words. "" with no reading. */
export function readingNote(reading) {
	if (reading === undefined) return "";
	if (reading.state === "not read") return reading.provider === undefined ? `stop not read: ${reading.cause}` : reading.cause;
	return reading.state === "read" ? "stop read" : "reading the stop";
}
