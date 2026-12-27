/** Put `author_name` beside each `author` of a parsed board result. Answers true when it added one. */
function addNames(value: unknown, nameOf: (address: string) => string | undefined): boolean {
	if (typeof value !== "object" || value === null) return false;
	let added = false;
	for (const item of Object.values(value)) added = addNames(item, nameOf) || added;
	const { author } = value as { author?: unknown };
	const name = typeof author === "string" ? nameOf(author) : undefined;
	if (name === undefined) return added;
	(value as { author_name?: string }).author_name = name;
	return true;
}

/** The text of a board result with the name of each author. A text that is not JSON, or names no known author, stays as it is. */
export function withAuthorNames(resultText: string, nameOf: (address: string) => string | undefined): string {
	let result: unknown;
	try {
		result = JSON.parse(resultText);
	} catch {
		return resultText;
	}
	return addNames(result, nameOf) ? JSON.stringify(result) : resultText;
}
