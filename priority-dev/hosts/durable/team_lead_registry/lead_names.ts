/** The names of the team leads (contracts.md, "Finding another lead"). */
const NAME = /^[A-Za-z0-9 _-]{1,32}$/;
const MAX_LENGTH = 32;
const RESERVED = ["orchestrator", "root", "chief", "engineer"];

/** Throws for a name that a start cannot take. An empty or missing name passes: it gives the default name. */
export function checkLeadName(name: string | undefined): void {
	if (name && !NAME.test(name)) throw new Error(`A team lead name holds 1 to ${MAX_LENGTH} letters, digits, spaces, "_" or "-"`);
}

/** The id of the team lead that `named` names, by id or by name. An unknown one stays as it is. */
export function leadIdOf(names: ReadonlyMap<string, string>, named: string): string {
	if (names.has(named)) return named;
	return [...names].find(([, name]) => name === named)?.[0] ?? named;
}

/** The name of a team lead that was started with none. */
export const defaultLeadName = (childId: string) => `lead-${childId.replace(/^team-lead-/, "").slice(0, 4)}`;

/** `requested`, or else the default name, with `-2`, `-3`, and so on while it is taken or reserved. Case does not count. */
export function freeLeadName(requested: string | undefined, childId: string, taken: Iterable<string>): string {
	const used = new Set([...RESERVED, ...[...taken].map((name) => name.toLowerCase())]);
	const base = requested || defaultLeadName(childId);
	let name = base;
	for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, MAX_LENGTH - `-${n}`.length)}-${n}`;
	return name;
}
