export type RepoRef = { owner: string; name: string };

const PART = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const LINK_START = /^(?:https:\/\/(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)/i;
/** What stands around a word of a sentence: spaces, punctuation, quotes, brackets, and the marks of markdown. */
const BETWEEN_WORDS = /[\s"'`<>()\[\]{},;!?*|“”‘’«»…—]+/;

/** One repo has one key: letter case does not count. */
export const repoKey = ({ owner, name }: RepoRef) => `${owner}/${name}`.toLowerCase();

/** The repo of `owner/name`, or of an https or ssh GitHub link to it, with or without `.git` or `/tree/...`. Else undefined. */
export function repoFromLink(text: string): RepoRef | undefined {
	const path = text.replace(LINK_START, "");
	const [owner = "", rawName = "", ...rest] = path.split("/");
	const linked = path !== text;
	if (rest.length > 0 && !(linked && (rest[0] === "tree" || rest.join("") === ""))) return undefined;
	const name = rawName.replace(/\.git$/i, "");
	return PART.test(owner) && PART.test(name) ? { owner, name } : undefined;
}

/** The repo of one word of a sentence: a whole `owner/name`, or any GitHub link into the repo. */
function repoOfWord(word: string): RepoRef | undefined {
	const bare = (word.startsWith("_") ? word.replace(/^_+|_+$/g, "") : word).replace(/[.:]+$/, "").replace(/^repo:/, "");
	if (!LINK_START.test(bare)) return repoFromLink(bare);
	const [owner, name] = bare.replace(LINK_START, "").split(/[/#]/);
	return repoFromLink(`${owner}/${name}`);
}

/** Each repo that a message names, by a link or by `owner/name`. A word that is no repo name, as `a/b/c`, names none. */
export const reposNamed = (text: string): RepoRef[] => text.split(BETWEEN_WORDS).flatMap((word) => repoOfWord(word) ?? []);

/**
 * The repo that a goal or a task names: the first whole word `repo:owner/name`. A name that ends in `.git` drops that suffix.
 * Undefined when the text names no repo, or when the owner or the name is not a plain GitHub name.
 */
export function repoOf(text: string): RepoRef | undefined {
	const token = text.split(/\s+/).find((word) => word.startsWith("repo:"));
	if (token === undefined) return undefined;
	const parts = token.slice("repo:".length).split("/");
	if (parts.length !== 2) return undefined;
	const [owner, rawName] = parts as [string, string];
	// A sentence may end with the repo, so a last full stop is not part of the name.
	const name = rawName.replace(/\.+$/, "").replace(/\.git$/, "");
	if (!PART.test(owner) || !PART.test(name)) return undefined;
	return { owner, name };
}
