// The reading view of the Board tab: the subject and the posts of the open thread, oldest first. A new read only appends the posts that are not there yet.
import { postNode, subjectNodes } from "./board_rows.js";
import { element } from "./page_dom.js";

/** `load(path)` as for the pane. */
export function boardReader({ load }) {
	const reader = document.getElementById("board-reader");
	const subject = document.getElementById("subject");
	const box = document.getElementById("posts");
	let row;
	let posts;
	let seenAtOpen = 0;
	let expanded = false;

	const nodesOf = (list) => list.map((post) => postNode(post, { expanded, onFold: toggleFold }));

	function drawSubject() {
		subject.replaceChildren(...subjectNodes(row, posts?.length));
	}

	function drawPosts() {
		const nodes = nodesOf(posts);
		if (seenAtOpen > 0 && seenAtOpen < nodes.length) nodes.splice(seenAtOpen, 0, element("div", "newline", "new since you last looked"));
		box.replaceChildren(...nodes, element("div", "end", "└─ end of thread"));
	}

	/** Scroll to the new line only when it is below the view. */
	function scrollToNew() {
		box.scrollTop = 0;
		const line = box.querySelector(".newline");
		if (line === null || line.getBoundingClientRect === undefined) return;
		const at = line.getBoundingClientRect().top - box.getBoundingClientRect().top;
		if (at > box.clientHeight - line.offsetHeight) box.scrollTop = at - box.clientHeight / 3;
	}

	function toggleFold() {
		if (posts === undefined) return;
		expanded = !expanded;
		const top = box.scrollTop;
		drawPosts();
		box.scrollTop = top;
		box.focus({ preventScroll: true });
	}

	/** Read the posts of the open thread. */
	async function read() {
		const id = row?.id;
		if (id === undefined) return;
		const found = await load(`/api/board/thread/${encodeURIComponent(id)}`);
		if (id !== row?.id) return;
		if (found === null || found === undefined) {
			if (posts === undefined) box.replaceChildren(element("p", "blank error-line", "The thread did not load. Trying again."));
			return;
		}
		const first = posts === undefined;
		const shown = posts?.length ?? 0;
		if (!first && found.posts.length <= shown) return;
		posts = found.posts;
		drawSubject();
		if (first) {
			drawPosts();
			scrollToNew();
		} else box.querySelector(".end").before(...nodesOf(posts.slice(shown)));
	}

	return {
		read,
		toggleFold,
		id: () => row?.id,
		/** The number of posts on the page. */
		count: () => posts?.length ?? 0,
		onScreen: () => !document.hidden && box.offsetParent !== null,
		/** Show the thread of this list row, with a skeleton until `read` brings its posts. */
		open(next, seen) {
			[row, posts, seenAtOpen, expanded] = [next, undefined, seen, false];
			reader.hidden = false;
			box.tabIndex = 0;
			drawSubject();
			box.replaceChildren(element("div", "skeleton"), element("div", "skeleton"));
		},
		close() {
			row = undefined;
			posts = undefined;
			reader.hidden = true;
			box.removeAttribute("tabindex");
			box.replaceChildren();
		},
		scroll(delta) {
			box.scrollTop += delta;
		},
		focus: () => box.focus({ preventScroll: true }),
	};
}
