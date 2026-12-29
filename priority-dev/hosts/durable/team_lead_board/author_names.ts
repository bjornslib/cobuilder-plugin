type NameOf = (address: string) => string | undefined;

/** Put `author_name` beside each `author` of a parsed board result, and `author_role` when `roleOf` gives one. Answers true when it added one. */
function addAuthors(value: unknown, nameOf: NameOf, roleOf: NameOf): boolean {
	if (typeof value !== "object" || value === null) return false;
	let added = false;
	for (const item of Object.values(value)) added = addAuthors(item, nameOf, roleOf) || added;
	const { author } = value as { author?: unknown };
	const name = typeof author === "string" ? nameOf(author) : undefined;
	if (name === undefined) return added;
	const role = roleOf(author as string);
	Object.assign(value, { author_name: name, ...(role === undefined ? {} : { author_role: role }) });
	return true;
}

/** The text of a board result with the name, and the role, of each author. A text that is not JSON, or names no known author, stays as it is. */
export function withAuthorNames(resultText: string, nameOf: NameOf, roleOf: NameOf = () => undefined): string {
	let result: unknown;
	try {
		result = JSON.parse(resultText);
	} catch {
		return resultText;
	}
	return addAuthors(result, nameOf, roleOf) ? JSON.stringify(result) : resultText;
}
