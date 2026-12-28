// The elements of the Board tab: a channel button, a thread row, and a post. Board text goes in as text, never as HTML.
import { clock, element } from "./page_dom.js";

/** A post of more lines than this shows its first and last lines only. */
const FOLD_OVER = 12;
const FOLD_HEAD = 6;
const FOLD_TAIL = 4;
const TAG_CLASS = { BLOCKER: "tag blocker", REPLY: "tag reply" };

const tagOf = (line) => /^([A-Z]+\d+-([A-Z]+):)/.exec(line);

/** The nodes of one line: the tag and each `[redacted]` become their own elements. */
function rich(line) {
	const nodes = [];
	const tag = tagOf(line);
	if (tag !== null) nodes.push(element("span", TAG_CLASS[tag[2]] ?? "tag", tag[1]));
	for (const part of line.slice(tag?.[1].length ?? 0).split(/(\[redacted\])/)) {
		if (part !== "") nodes.push(part === "[redacted]" ? element("span", "redacted", part) : document.createTextNode(part));
	}
	return nodes;
}

function handle(author) {
	const orchestrator = author.kind === "orchestrator";
	return element("span", orchestrator ? "handle orch" : "handle", `${orchestrator ? "◆" : "◇"} ${author.name}`);
}

/** A button of a list. Only the current one is a tab stop. */
function rowButton(className, current, onClick) {
	const node = element("button", `row ${className}`);
	node.type = "button";
	node.tabIndex = current ? 0 : -1;
	if (current) node.setAttribute("aria-current", "true");
	node.addEventListener("click", onClick);
	return node;
}

export function channelButton({ name, total, fresh, current, onClick }) {
	const node = rowButton("chan", current, onClick);
	node.append(element("span", "", name === "all" ? "all" : `#${name}`), " ", element("span", "fresh", fresh === 0 ? "" : `+${fresh}`), " ", element("span", "count", String(total)));
	return node;
}

function titleNode(thread) {
	const title = element("span", "title");
	title.append(...rich(thread.title));
	// The title tag is in the warn colour only while the newest line is still a blocker.
	const blocked = tagOf(thread.replies === 0 ? thread.title : thread.last.line)?.[2] === "BLOCKER";
	title.querySelector(".tag")?.classList.toggle("blocker", blocked);
	return title;
}

/** The second line of a row: the newest reply, or "no answer" under a blocker or a question. */
function lastLine(thread) {
	if (thread.replies > 0) {
		const last = element("span", "last");
		last.append(`↳ ${thread.last.author.name}: `, ...rich(thread.last.line));
		return [last];
	}
	return ["BLOCKER", "QUESTION"].includes(tagOf(thread.title)?.[2]) ? [element("span", "last", "no answer")] : [];
}

export function threadRow(thread, { current, open, mark, onClick }) {
	const node = rowButton("thread", current, onClick);
	node.dataset.id = thread.id;
	node.dataset.unread = String(mark !== "");
	node.dataset.open = String(open);
	node.title = thread.title;
	const markNode = element("span", "mark", mark);
	if (mark !== "") markNode.setAttribute("aria-label", mark === "N" ? "new thread" : `${mark.slice(1)} new posts`);
	const who = element("span", "who");
	who.append(handle(thread.author));
	if (thread.participants.length > 1) who.append(element("span", "dim", ` +${thread.participants.length - 1}`));
	node.append(markNode, element("span", "chname", `#${thread.channel}`), titleNode(thread), who);
	node.append(element("span", "replies", thread.replies === 0 ? "·" : String(thread.replies)), element("span", "when", clock(thread.lastAt)), ...lastLine(thread));
	return node;
}

function bodyNode(lines) {
	const body = element("p", "body");
	lines.forEach((line, at) => {
		if (line.startsWith(">")) body.append(element("span", "quote", line.replace(/^>\s?/, "")));
		else body.append(...rich(line), at === lines.length - 1 ? "" : "\n");
	});
	return body;
}

function textNodes(text, expanded, onFold) {
	const lines = text.split("\n");
	if (lines.length <= FOLD_OVER) return [bodyNode(lines)];
	const fold = element("button", "fold", expanded ? "┄ fold (e) ┄" : `┄ ${lines.length - FOLD_HEAD - FOLD_TAIL} more lines · show (e) ┄`);
	fold.type = "button";
	fold.addEventListener("click", onFold);
	return expanded ? [bodyNode(lines), fold] : [bodyNode(lines.slice(0, FOLD_HEAD)), fold, bodyNode(lines.slice(-FOLD_TAIL))];
}

export function postNode(post, { expanded, onFold }) {
	const { author } = post;
	const orchestrator = author.kind === "orchestrator";
	const node = element("section", orchestrator ? "post orch" : "post");
	const head = element("div", "head");
	head.append(handle(author), element("span", "role", orchestrator ? "orchestrator" : "team lead"), element("span", "when", clock(post.createdAt)));
	const from = element("div", "from", author.task === undefined ? author.address : `${author.address} · ${author.task}`);
	node.append(head, from, ...textNodes(post.text, expanded, onFold));
	return node;
}

/** The title and the facts above the posts of the open thread. */
export function subjectNodes(thread, posts) {
	// The posts are newer than the list row: a reply can bring a new author.
	const authors = posts === undefined ? thread.participants : [...new Map(posts.map((post) => [post.author.address, post.author])).values()];
	const title = element("h1");
	title.append(...rich(thread.title));
	title.title = thread.title;
	const count = posts?.length ?? thread.replies + 1;
	return [title, element("p", "", `#${thread.channel} · ${count} ${count === 1 ? "post" : "posts"} · ${authors.map((author) => author.name).join(", ")}`)];
}
