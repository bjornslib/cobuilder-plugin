// The Board tab, read-only: the channels, the threads newest first, and the open thread. It reads GET /api/board and GET /api/board/thread/<id>.
import { mountBoardKeys } from "./board_keys.js";
import { boardReader } from "./board_reader.js";
import { channelButton, threadRow } from "./board_rows.js";
import { boardSeen } from "./board_seen.js";
import { element } from "./page_dom.js";

const EMPTY = "No messages yet. Team leads and the orchestrator post here when they share a blocker, a question or a notice.";

/**
 * Mount the tab. `load(path)` resolves the parsed JSON of a GET on the host, or null when it failed.
 * `show(target)` opens the tab: it reads the board when it has not, and opens the thread `target.thread`.
 * `refresh()` is one poll: it reads the list, and then the open thread. A read that changes nothing leaves the DOM alone.
 */
export function mountBoardPane({ load }) {
	const view = document.getElementById("board-view");
	const main = document.getElementById("board-main");
	const channelList = document.getElementById("channel-list");
	const threadList = document.getElementById("thread-list");
	const message = document.getElementById("message");
	const seen = boardSeen();
	const reader = boardReader({ load });
	let threads;
	let listText;
	let failed = false;
	let channel = "all";
	let cursor;
	/** The thread that `show` named and the pane has not opened yet. */
	let wanted;
	let reading;

	const inChannel = (name = channel) => (threads ?? []).filter((thread) => name === "all" || thread.channel === name);
	const channels = () => ["all", ...[...new Set((threads ?? []).map((thread) => thread.channel))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))];
	const current = (list) => list.querySelector('[aria-current="true"]');
	const setHash = (id) => history.replaceState(null, "", id === undefined ? "#board" : `#board&thread=${encodeURIComponent(id)}`);

	function focusCurrent(list = threadList) {
		const node = current(list);
		node?.focus({ preventScroll: true });
		node?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
	}

	function drawChannels() {
		const focused = channelList.contains(document.activeElement);
		const names = threads === undefined ? [] : channels();
		channelList.replaceChildren(
			...names.map((name) => {
				const rows = inChannel(name);
				const onClick = () => {
					setChannel(name);
					focusCurrent(channelList);
				};
				return channelButton({ name, total: rows.length, fresh: rows.filter(seen.unread).length, current: name === channel, onClick });
			}),
		);
		if (focused) current(channelList)?.focus({ preventScroll: true });
	}

	function indexNodes(rows) {
		if (threads === undefined) return failed ? [element("p", "blank error-line", "The board did not load. Trying again.")] : [1, 2, 3, 4, 5, 6].map(() => element("div", "skeleton"));
		if (rows.length === 0) return [element("p", "blank", EMPTY)];
		if (!rows.some((thread) => thread.id === cursor)) cursor = rows[0].id;
		return rows.map((thread) => threadRow(thread, { current: thread.id === cursor, open: thread.id === reader.id(), mark: seen.mark(thread), onClick: () => openThread(thread.id) }));
	}

	function drawIndex() {
		const rows = inChannel();
		const focused = threadList.contains(document.activeElement);
		const top = threadList.scrollTop;
		const fresh = rows.filter(seen.unread).length;
		document.getElementById("index-title").textContent = channel === "all" ? "all threads" : `#${channel}`;
		document.getElementById("index-note").textContent = fresh === 0 ? "" : `${fresh} with new posts`;
		threadList.replaceChildren(...indexNodes(rows));
		threadList.scrollTop = top;
		if (focused) current(threadList)?.focus({ preventScroll: true });
	}

	function draw() {
		drawChannels();
		drawIndex();
		const fresh = (threads ?? []).filter(seen.unread).length;
		document.getElementById("tab-new").textContent = fresh === 0 ? "" : `+${fresh}`;
	}

	/** Mark the posts on the screen as read. Returns whether a mark moved. */
	const markRead = () => !view.hidden && reader.id() !== undefined && reader.onScreen() && seen.raise(reader.id(), reader.count());

	function showPane(name) {
		main.dataset.view = name;
		main.classList.toggle("has-thread", reader.id() !== undefined);
	}

	async function openThread(id) {
		const row = threads?.find((thread) => thread.id === id);
		if (row === undefined) return;
		cursor = id;
		message.textContent = "";
		const changed = reader.id() !== id;
		if (changed) reader.open(row, seen.count(id));
		showPane("reader");
		setHash(id);
		draw();
		current(threadList)?.scrollIntoView?.({ block: "nearest" });
		reader.focus();
		// Only posts on the screen count as read: a thread that does not load keeps its mark.
		if (changed) await reader.read();
		if (markRead()) draw();
	}

	function openWanted() {
		const id = wanted;
		wanted = undefined;
		return openThread(id);
	}

	function back() {
		showPane("index");
		focusCurrent();
	}

	function setChannel(name) {
		channel = name;
		cursor = undefined;
		message.textContent = "";
		showPane("index");
		draw();
	}

	function move(step) {
		const rows = inChannel();
		if (rows.length === 0) return;
		const at = rows.findIndex((thread) => thread.id === cursor);
		cursor = rows[Math.max(0, Math.min(rows.length - 1, at + step))].id;
		drawIndex();
		focusCurrent();
	}

	function stepChannel(step) {
		const names = channels();
		setChannel(names[(names.indexOf(channel) + step + names.length) % names.length]);
		focusCurrent();
	}

	/** Open the next thread with new posts, over all channels. */
	function nextNew() {
		const all = threads ?? [];
		const at = all.findIndex((thread) => thread.id === cursor);
		const next = [...all.slice(at + 1), ...all.slice(0, at + 1)].find((thread) => seen.unread(thread) && thread.id !== reader.id());
		if (next === undefined) {
			message.textContent = "no more new posts";
			return;
		}
		if (channel !== "all" && next.channel !== channel) channel = "all";
		openThread(next.id);
	}

	/** Take a new list. Returns whether it differs from the one before. */
	function takeList(body) {
		const text = JSON.stringify(body);
		if (text === listText) return false;
		listText = text;
		threads = body.threads;
		seen.fill(threads);
		if (!channels().includes(channel)) channel = "all";
		if (reader.id() !== undefined && !threads.some((thread) => thread.id === reader.id())) {
			reader.close();
			showPane("index");
			if (!view.hidden) setHash();
		}
		return true;
	}

	async function read() {
		const body = await load("/api/board");
		if (body === null || body === undefined) {
			if (threads === undefined && !failed) {
				failed = true;
				draw();
			}
			return;
		}
		let changed = takeList(body);
		await reader.read();
		if (markRead()) changed = true;
		if (changed) draw();
		if (wanted !== undefined) await openWanted();
	}

	/** One read at a time: a call during a read joins it. */
	function refresh() {
		reading ??= read().finally(() => {
			reading = undefined;
		});
		return reading;
	}

	showPane("index");
	document.getElementById("back").addEventListener("click", back);
	mountBoardKeys({ view, move, scroll: reader.scroll, open: () => openThread(cursor), back, nextNew, fold: reader.toggleFold, stepChannel });

	return {
		async show(target = {}) {
			view.hidden = false;
			wanted = target.thread;
			setHash(wanted ?? reader.id());
			if (threads === undefined) {
				draw();
				await refresh();
			} else if (wanted !== undefined) await openWanted();
			if (target.thread === undefined) focusCurrent();
		},
		refresh,
	};
}
