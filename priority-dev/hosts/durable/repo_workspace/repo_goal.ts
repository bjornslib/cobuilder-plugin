export type RepoRef = { owner: string; name: string };

const PART = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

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
