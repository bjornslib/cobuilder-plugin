// Edits of a parsed YAML document that lose no comment. The `yaml` library keeps a comment on a node, so a node that goes hands its comments on.
import { type Document, isMap, isNode, isPair, isScalar, isSeq, type Node, type YAMLMap } from "yaml";

/** Each comment of `part` and of what it holds, in the order of the file. */
function commentsIn(part: unknown): string[] {
	if (isPair(part)) return [...commentsIn(part.key), ...commentsIn(part.value)];
	if (!isNode(part)) return [];
	const inner = isMap(part) || isSeq(part) ? part.items.flatMap(commentsIn) : [];
	return [part.commentBefore, ...inner, part.comment].filter((comment): comment is string => typeof comment === "string");
}

const joined = (...comments: (string | null | undefined)[]) => comments.filter((comment) => typeof comment === "string").join("\n");

/** Removes `key` of `map`. Its comments go before the next key, or to the end of the map. */
export function removeKey(document: Document, map: YAMLMap, key: string): void {
	const at = map.items.findIndex((pair) => String(isScalar(pair.key) ? pair.key.value : pair.key) === key);
	if (at === -1) return;
	const comments = commentsIn(map.items.splice(at, 1)[0]);
	if (comments.length === 0) return;
	const next = map.items[at];
	if (next === undefined) {
		map.comment = joined(map.comment, ...comments);
		return;
	}
	const nextKey = (isNode(next.key) ? next.key : document.createNode(next.key)) as Node;
	nextKey.commentBefore = joined(...comments, nextKey.commentBefore);
	next.key = nextKey;
}

/** Sets `key` of `map` to `value`. The comments of the old value stay at the new one. */
export function setKey(document: Document, map: YAMLMap, key: string, value: unknown): void {
	const old = map.get(key, true);
	// The library writes a new plain value into the old node, which keeps its comments.
	if (isScalar(old) && typeof value !== "object") {
		map.set(key, value);
		return;
	}
	const node = document.createNode(value) as Node;
	const comments = commentsIn(old);
	if (comments.length > 0) node.commentBefore = joined(...comments);
	map.set(key, node);
}

/** Sets the list `key` of `map`. An entry that stays keeps its comments, and the comments of an entry that goes move to the end of the list. */
export function setList(document: Document, map: YAMLMap, key: string, values: string[]): void {
	const list = map.get(key, true);
	if (!isSeq(list)) return setKey(document, map, key, values);
	const old = [...list.items];
	list.items = values.map((value) => {
		const at = old.findIndex((item) => isScalar(item) && item.value === value);
		return at === -1 ? document.createNode(value) : old.splice(at, 1)[0];
	});
	const comments = old.flatMap(commentsIn);
	if (comments.length > 0) list.comment = joined(list.comment, ...comments);
}
