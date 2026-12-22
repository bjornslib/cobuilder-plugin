// The read marks of the Board tab: thread id -> posts read, in the browser storage. The first visit fills them from the first list, so it marks nothing.

const KEY = "priority.board.seen";

function stored() {
	try {
		const parsed = JSON.parse(localStorage.getItem(KEY));
		return parsed !== null && typeof parsed === "object" ? new Map(Object.entries(parsed)) : null;
	} catch {
		return null;
	}
}

export function boardSeen() {
	let marks = stored();

	function save() {
		try {
			localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(marks)));
		} catch {
			// No storage: the marks last as long as the page.
		}
	}

	const fresh = (thread) => thread.replies + 1 - (marks?.get(thread.id) ?? 0);

	return {
		fill(threads) {
			if (marks !== null) return;
			marks = new Map(threads.map((thread) => [thread.id, thread.replies + 1]));
			save();
		},
		count: (id) => marks?.get(id) ?? 0,
		/** Move the mark of a thread up to `count`. Returns whether it moved. */
		raise(id, count) {
			if (marks === null || (marks.get(id) ?? 0) >= count) return false;
			marks.set(id, count);
			save();
			return true;
		},
		unread: (thread) => marks !== null && fresh(thread) > 0,
		/** "", "N" for a new thread, or "+k" for new replies. */
		mark: (thread) => (marks === null || fresh(thread) <= 0 ? "" : marks.has(thread.id) ? `+${fresh(thread)}` : "N"),
	};
}
