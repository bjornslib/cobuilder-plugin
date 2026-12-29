/**
 * The closed format of a team file (epic-E9-design.md, "Parse."). The file is JSON or YAML, input from another person.
 * A refusal names the field and the line, and never quotes a value of the file.
 */
import { isMap, isScalar, isSeq, LineCounter, parseAllDocuments, type ParsedNode } from "yaml";
import { repoOf } from "../repo_workspace/repo_goal.ts";
import { SECRET_NAME } from "../secret_sharing/secret_vault.ts";
import { checkLeadName } from "../team_lead_registry/lead_names.ts";

export type TeamFile = {
	version: 1;
	name: string;
	description: string;
	goal: string;
	repo?: string;
	secrets: string[];
	teamLead?: { provider: string; model: string };
};

export const MAX_TEAM_FILE_BYTES = 65_536;

const FIELDS = new Set(["version", "name", "description", "goal", "repo", "secrets", "teamLead"]);
const MODEL_FIELDS = new Set(["provider", "model"]);
/** Only a key of this shape is safe to show: any other may be a value that stands in the place of a key. */
const SHOWN_KEY = /^[A-Za-z_]{1,32}$/;
const UNPRINTABLE = /(?!\n)[\p{Cc}\p{Cf}]/u;

/** What the host would act on in a goal, as a value holds it and as a line of the file holds it. */
const GOAL_WORDS = [
	{ word: "secret:", inValue: /(?<![A-Za-z0-9])secret:/, inSource: /(?<![A-Za-z0-9])secret:/ },
	{ word: "repo:", inValue: /(?<![A-Za-z0-9])repo:/, inSource: /(?<![A-Za-z0-9])repo:/ },
	{ word: "Check:", inValue: /^[^\S\n\r\u2028\u2029]*Check:/m, inSource: /^[ \t]*Check:/m },
];

type Source = { text: string; lineAt(offset: number): number };
type Entry = { key: ParsedNode; value: ParsedNode | null };

const lineOf = (source: Source, node: ParsedNode) => source.lineAt(node.range[0]);

function refuse(line: number | null, reason: string): never {
	throw new Error(line === null ? `${reason}.` : `Line ${line}: ${reason}.`);
}

/** The top node of the one YAML document of `text`. The messages of `yaml` quote the source, so only its error code is shown. */
function documentOf(text: string): { top: ParsedNode | null; source: Source } {
	const counter = new LineCounter();
	const source: Source = { text, lineAt: (offset) => counter.linePos(offset).line };
	const [first, second] = [...parseAllDocuments(text, { lineCounter: counter, prettyErrors: false, uniqueKeys: false })];
	const fault = first?.errors[0] ?? first?.warnings[0];
	if (fault !== undefined) refuse(source.lineAt(fault.pos[0]), `the file is not valid YAML or JSON (${fault.code.toLowerCase().replaceAll("_", " ")})`);
	if (second !== undefined) refuse(source.lineAt(second.range[0]), "a team file holds one document only");
	return { top: first?.contents ?? null, source };
}

/** The fields of a map, each of which `allowed` names. `prefix` is the path of the map. */
function fieldsOf(source: Source, node: ParsedNode, allowed: Set<string>, prefix: string): Map<string, Entry> {
	if (!isMap<ParsedNode, ParsedNode | null>(node)) refuse(lineOf(source, node), prefix === "" ? "a team file is a list of fields" : `the field "${prefix.slice(0, -1)}" must hold fields`);
	const fields = new Map<string, Entry>();
	for (const { key, value } of node.items) {
		const name = isScalar(key) ? String(key.value) : "";
		if (!allowed.has(name)) {
			const shown = SHOWN_KEY.test(name) ? ` "${prefix}${name}"` : prefix === "" ? "" : ` of "${prefix.slice(0, -1)}"`;
			refuse(lineOf(source, key), `the field${shown} is not allowed in a team file`);
		}
		// The duplicate check of `yaml` is off, because its time grows with the square of the keys.
		if (fields.has(name)) refuse(lineOf(source, key), `the field "${prefix}${name}" stands twice`);
		fields.set(name, { key, value });
	}
	return fields;
}

/** A text that is not blank and holds no control or format character. */
function textOf(source: Source, node: ParsedNode, field: string): string {
	const value = isScalar(node) ? node.value : undefined;
	if (typeof value !== "string") refuse(lineOf(source, node), `the field "${field}" must be text`);
	if (UNPRINTABLE.test(value)) refuse(lineOf(source, node), `the field "${field}" holds a control or format character`);
	if (value.trim() === "") refuse(lineOf(source, node), `the field "${field}" is empty`);
	return value;
}

/** The text of the field, or undefined when the file leaves it out. */
function optionalText(source: Source, fields: Map<string, Entry>, name: string, field = name): string | undefined {
	const entry = fields.get(name);
	return entry === undefined ? undefined : textOf(source, entry.value ?? entry.key, field);
}

function requiredText(source: Source, fields: Map<string, Entry>, name: string, field = name, line: number | null = null): string {
	return optionalText(source, fields, name, field) ?? refuse(line, `the field "${field}" is missing`);
}

function versionOf(source: Source, fields: Map<string, Entry>): 1 {
	const entry = fields.get("version") ?? refuse(null, 'the field "version" is missing');
	const node = entry.value ?? entry.key;
	if (!isScalar(node) || node.value !== 1) refuse(lineOf(source, node), 'the field "version" must be the number 1');
	return 1;
}

function nameOf(source: Source, fields: Map<string, Entry>): string {
	const name = requiredText(source, fields, "name");
	try {
		checkLeadName(name);
	} catch (error) {
		refuse(lineOf(source, fields.get("name")!.value!), `the field "name" is refused: ${(error as Error).message}`);
	}
	return name;
}

/** The goal. A word is reported at the line of the file that holds it, or at the start of the goal when an escape or a fold hides that line. */
function goalOf(source: Source, fields: Map<string, Entry>): string {
	const goal = requiredText(source, fields, "goal");
	const bad = GOAL_WORDS.find(({ inValue }) => inValue.test(goal));
	if (bad === undefined) return goal;
	const [start, end] = fields.get("goal")!.value!.range;
	const at = source.text.slice(start, end).search(bad.inSource);
	refuse(source.lineAt(start + Math.max(at, 0)), `the field "goal" must not hold "${bad.word}"${bad.word === "Check:" ? " at the start of a line" : ""}`);
}

function repoFieldOf(source: Source, fields: Map<string, Entry>): string | undefined {
	const repo = optionalText(source, fields, "repo");
	if (repo === undefined) return undefined;
	const ref = repoOf(`repo:${repo}`);
	if (ref === undefined || `${ref.owner}/${ref.name}` !== repo) refuse(lineOf(source, fields.get("repo")!.value!), 'the field "repo" must be owner/name');
	return repo;
}

function secretsOf(source: Source, fields: Map<string, Entry>): string[] {
	const entry = fields.get("secrets");
	if (entry === undefined) return [];
	const node = entry.value ?? entry.key;
	if (!isSeq<ParsedNode>(node)) refuse(lineOf(source, node), 'the field "secrets" must be a list of secret names');
	return node.items.map((item) => {
		const name = textOf(source, item, "secrets");
		if (!SECRET_NAME.test(name)) refuse(lineOf(source, item), 'the field "secrets" holds names only, of capital letters, digits and "_"');
		return name;
	});
}

function teamLeadOf(source: Source, fields: Map<string, Entry>): TeamFile["teamLead"] {
	const entry = fields.get("teamLead");
	if (entry === undefined) return undefined;
	const node = entry.value ?? entry.key;
	const own = fieldsOf(source, node, MODEL_FIELDS, "teamLead.");
	const text = (name: string) => requiredText(source, own, name, `teamLead.${name}`, lineOf(source, node));
	return { provider: text("provider"), model: text("model") };
}

/** The team file of `text`. Throws with the field and the line of the first fault. */
export function parseTeamFile(text: string): TeamFile {
	const { top, source } = documentOf(text);
	if (top === null) refuse(null, "the file is empty");
	const fields = fieldsOf(source, top, FIELDS, "");
	const version = versionOf(source, fields);
	const name = nameOf(source, fields);
	const description = optionalText(source, fields, "description") ?? "";
	const goal = goalOf(source, fields);
	const repo = repoFieldOf(source, fields);
	const secrets = secretsOf(source, fields);
	const teamLead = teamLeadOf(source, fields);
	return { version, name, description, goal, ...(repo === undefined ? {} : { repo }), secrets, ...(teamLead === undefined ? {} : { teamLead }) };
}
