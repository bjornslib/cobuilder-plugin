// Edits of a parsed YAML document that lose no comment. The `yaml` library keeps a comment on a node, so a node that goes hands its comments on.
import { type Document, isMap, isNode, isPair, isScalar, isSeq, type Node, type Pair, visit, type YAMLMap } from "yaml";

/** Each comment of `part` and of what it holds, in the order of the file. */
function commentsIn(part: unknown): string[] {
	if (isPair(part)) return [...commentsIn(part.key), ...commentsIn(part.value)];
	if (!isNode(part)) return [];
	const inner = isMap(part) || isSeq(part) ? part.items.flatMap(commentsIn) : [];
	return [part.commentBefore, ...inner, part.comment].filter((comment): comment is string => typeof comment === "string");
}

const joined = (...comments: (string | null | undefined)[]) => comments.filter((comment) => typeof comment === "string").join("\n");

const keyName = (pair: Pair) => String(isScalar(pair.key) ? pair.key.value : pair.key);

/** Puts a copy of its value in place of each alias, so an edit of one place changes no other place. The comments of an anchor stay at the anchor. */
export function expandAliases(document: Document): void {
	visit(document, {
		Alias(_, alias) {
			// The visit goes in the order of the file, so the anchored node holds no alias by now.
			const copy = alias.resolve(document)?.clone() as Node;
			visit(copy as Node & Document["contents"], {
				Node(_, node) {
					delete (node as { anchor?: string }).anchor;
					node.comment = null;
					node.commentBefore = null;
				},
			});
			copy.comment = alias.comment;
			copy.commentBefore = alias.commentBefore;
			return copy;
		},
	});
}

/** Puts the entries of each merge key `<<` of `map` in its place, so each of them can change. Call it after `expandAliases`. */
export function expandMerges(map: YAMLMap): void {
	// YAML 1.1 reads `<<` as a symbol of the merge.
	const isMerge = (pair: Pair) => isScalar(pair.key) && (typeof pair.key.value === "symbol" || pair.key.value === "<<");
	const taken = new Set(map.items.filter((pair) => !isMerge(pair)).map(keyName));
	for (let at = map.items.findIndex(isMerge); at !== -1; at = map.items.findIndex(isMerge)) {
		const merge = map.items[at] as Pair;
		const sources = isSeq(merge.value) ? merge.value.items : [merge.value];
		const added = sources.flatMap((source) => (isMap(source) ? source.items : [])).filter((pair) => !taken.has(keyName(pair)) && taken.add(keyName(pair)) !== undefined);
		// The entries that the merge leaves out hand their comments on, as the merge key does.
		const kept = new Set<unknown>(added);
		const comments = [...commentsIn(merge.key), ...sources.flatMap((source) => (isMap(source) ? [source.commentBefore, source.comment, ...source.items.filter((pair) => !kept.has(pair)).flatMap(commentsIn)] : commentsIn(source)))];
		map.items.splice(at, 1, ...added);
		if (comments.some((comment) => typeof comment === "string")) map.commentBefore = joined(map.commentBefore, ...comments);
	}
}

/** Removes `key` of `map`. Its comments go before the next key, or to the end of the map. */
export function removeKey(document: Document, map: YAMLMap, key: string): void {
	const at = map.items.findIndex((pair) => keyName(pair) === key);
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
