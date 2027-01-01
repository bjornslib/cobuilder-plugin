/**
 * Closed parser and directory listing for shape YAML files (epic-S3-design.md).
 * Refusals name the exact field or marker and its 1-based line number, and never echo file values.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { isMap, isScalar, isSeq, LineCounter, parseAllDocuments, type ParsedNode } from "yaml";
import type { AccessMode, WorkspaceMode } from "../goal_delivery/launch_spec.ts";

export type ShapeRole = { count: number; models: string[]; workspace: WorkspaceMode; access?: AccessMode };
export type ShapeFile = { shape: string; useWhen: string; roles: Record<string, ShapeRole>; combine?: string; limits?: { reviewRounds?: number } };
export type ShapeSummary = { name: string; shape: string; useWhen: string };

const TOP_FIELDS = new Set(["shape", "use_when", "roles", "combine", "limits"]);
const ROLE_FIELDS = new Set(["count", "models", "workspace", "access"]);
const LIMIT_FIELDS = new Set(["review_rounds"]);
const FORBIDDEN_KEYS = new Set(["repo", "repos", "secret", "secrets", "steps", "check", "Check"]);
const WORKSPACE_MODES = new Set<WorkspaceMode>(["own", "shared-one-writer", "shared-multi-writer"]);
const ACCESS_MODES = new Set<AccessMode>(["read-write", "read"]);
const SHOWN_KEY = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/;
const UNPRINTABLE = /(?!\n)[\p{Cc}\p{Cf}]/u;
const USE_WHEN_MARKERS = [
	{ word: "secret:", inValue: /(?<![A-Za-z0-9])secret:/, inSource: /(?<![A-Za-z0-9])secret:/ },
	{ word: "repo:", inValue: /(?<![A-Za-z0-9])repo:/, inSource: /(?<![A-Za-z0-9])repo:/ },
	{ word: "Check:", inValue: /^[^\S\n\r\u2028\u2029]*Check:/m, inSource: /^[ \t]*Check:/m },
];

type Source = { text: string; lineAt(offset: number): number };
type Entry = { key: ParsedNode; value: ParsedNode | null };

const lineOf = (source: Source, node: ParsedNode) => source.lineAt(node.range[0]);
const refuse = (line: number | null, reason: string): never => {
	throw new Error(line === null ? `${reason}.` : `Line ${line}: ${reason}.`);
};

function documentOf(text: string): { top: ParsedNode | null; source: Source } {
	const counter = new LineCounter();
	const source: Source = { text, lineAt: (offset) => counter.linePos(offset).line };
	const [first, second] = [...parseAllDocuments(text, { lineCounter: counter, prettyErrors: false, uniqueKeys: false })];
	const fault = first?.errors[0] ?? first?.warnings[0];
	if (fault !== undefined) refuse(source.lineAt(fault.pos[0]), `the file is not valid YAML (${fault.code.toLowerCase().replaceAll("_", " ")})`);
	if (second !== undefined) refuse(source.lineAt(second.range[0]), "a shape file holds one document only");
	return { top: first?.contents ?? null, source };
}

function fieldsOf(source: Source, node: ParsedNode, allowed: Set<string>, prefix: string): Map<string, Entry> {
	if (!isMap<ParsedNode, ParsedNode | null>(node)) {
		refuse(lineOf(source, node), prefix === "" ? "a shape file must be a map of fields" : `the field "${prefix.slice(0, -1)}" must be a map`);
	}
	const fields = new Map<string, Entry>();
	for (const { key, value } of node.items) {
		const name = isScalar(key) ? String(key.value) : "";
		if (FORBIDDEN_KEYS.has(name)) refuse(lineOf(source, key), `the forbidden field "${prefix}${name}" is not allowed in a shape file`);
		if (!allowed.has(name)) {
			const shown = SHOWN_KEY.test(name) ? ` "${prefix}${name}"` : prefix === "" ? "" : ` of "${prefix.slice(0, -1)}"`;
			refuse(lineOf(source, key), `unknown field${shown} is not allowed in a shape file`);
		}
		if (fields.has(name)) refuse(lineOf(source, key), `the field "${prefix}${name}" stands twice`);
		fields.set(name, { key, value });
	}
	return fields;
}

function textOf(source: Source, node: ParsedNode, field: string): string {
	const value = isScalar(node) ? node.value : undefined;
	if (typeof value !== "string") refuse(lineOf(source, node), `the field "${field}" must be text`);
	if (UNPRINTABLE.test(value)) refuse(lineOf(source, node), `the field "${field}" holds a control or format character`);
	if (value.trim() === "") refuse(lineOf(source, node), `the field "${field}" is empty`);
	return value;
}

function requiredText(source: Source, fields: Map<string, Entry>, name: string, field = name, line: number | null = null): string {
	const entry = fields.get(name) ?? refuse(line, `the required field "${field}" is missing`);
	return textOf(source, entry.value ?? entry.key, field);
}

function positiveIntOf(source: Source, node: ParsedNode, field: string): number {
	if (!isScalar(node) || typeof node.value !== "number" || !Number.isInteger(node.value) || node.value < 1) {
		refuse(lineOf(source, node), `the field "${field}" must be a positive integer`);
	}
	return node.value;
}

function useWhenOf(source: Source, fields: Map<string, Entry>): string {
	const text = requiredText(source, fields, "use_when");
	const bad = USE_WHEN_MARKERS.find(({ inValue }) => inValue.test(text));
	if (bad === undefined) return text;
	const node = fields.get("use_when")!.value ?? fields.get("use_when")!.key;
	const [start, end] = node.range;
	const at = source.text.slice(start, end).search(bad.inSource);
	refuse(source.lineAt(start + Math.max(at, 0)), `the field "use_when" must not hold "${bad.word}"`);
}

function modelsOf(source: Source, fields: Map<string, Entry>, prefix: string, roleLine: number): string[] {
	const entry = fields.get("models") ?? refuse(roleLine, `the required field "${prefix}models" is missing`);
	const node = entry.value ?? entry.key;
	if (!isSeq<ParsedNode>(node) || node.items.length === 0) refuse(lineOf(source, node), `the field "${prefix}models" must be a non-empty list`);
	return node.items.map((item) => {
		const raw = isScalar(item) ? item.value : undefined;
		if (typeof raw !== "string" || UNPRINTABLE.test(raw)) refuse(lineOf(source, item), `the field "${prefix}models" must hold strings`);
		const split = raw.indexOf("/");
		if (split <= 0 || split === raw.length - 1 || raw.slice(0, split).trim() === "" || raw.slice(split + 1).trim() === "") {
			refuse(lineOf(source, item), `the field "${prefix}models" entries must be provider/modelId`);
		}
		return raw;
	});
}

function roleOf(source: Source, roleName: string, node: ParsedNode): ShapeRole {
	const prefix = `roles.${roleName}.`;
	const roleLine = lineOf(source, node);
	const fields = fieldsOf(source, node, ROLE_FIELDS, prefix);
	const countEntry = fields.get("count") ?? refuse(roleLine, `the required field "${prefix}count" is missing`);
	const count = positiveIntOf(source, countEntry.value ?? countEntry.key, `${prefix}count`);
	const models = modelsOf(source, fields, prefix, roleLine);
	const workspace = requiredText(source, fields, "workspace", `${prefix}workspace`, roleLine);
	if (!WORKSPACE_MODES.has(workspace as WorkspaceMode)) refuse(lineOf(source, fields.get("workspace")!.value ?? fields.get("workspace")!.key), `the field "${prefix}workspace" is invalid`);
	const accessEntry = fields.get("access");
	let access: AccessMode | undefined;
	if (accessEntry !== undefined) {
		const accText = textOf(source, accessEntry.value ?? accessEntry.key, `${prefix}access`);
		if (!ACCESS_MODES.has(accText as AccessMode)) refuse(lineOf(source, accessEntry.value ?? accessEntry.key), `the field "${prefix}access" is invalid`);
		access = accText as AccessMode;
	}
	return { count, models, workspace: workspace as WorkspaceMode, ...(access === undefined ? {} : { access }) };
}

function rolesOf(source: Source, fields: Map<string, Entry>): Record<string, ShapeRole> {
	const entry = fields.get("roles") ?? refuse(null, 'the required field "roles" is missing');
	const node = entry.value ?? entry.key;
	if (!isMap<ParsedNode, ParsedNode | null>(node) || node.items.length === 0) refuse(lineOf(source, entry.key), 'the field "roles" must be a non-empty map');
	const roles: Record<string, ShapeRole> = {};
	for (const { key, value } of node.items) {
		const roleName = textOf(source, key, "roles");
		if (FORBIDDEN_KEYS.has(roleName)) refuse(lineOf(source, key), `the forbidden field "roles.${roleName}" is not allowed in a shape file`);
		if (Object.hasOwn(roles, roleName)) refuse(lineOf(source, key), `the role "${roleName}" stands twice`);
		roles[roleName] = roleOf(source, roleName, value ?? key);
	}
	return roles;
}

function limitsOf(source: Source, fields: Map<string, Entry>): ShapeFile["limits"] {
	const entry = fields.get("limits");
	if (entry === undefined) return undefined;
	const limitFields = fieldsOf(source, entry.value ?? entry.key, LIMIT_FIELDS, "limits.");
	const roundsEntry = limitFields.get("review_rounds");
	return roundsEntry === undefined ? {} : { reviewRounds: positiveIntOf(source, roundsEntry.value ?? roundsEntry.key, "limits.review_rounds") };
}

/** Parse and validate a shape YAML file into a normalized `ShapeFile`. */
export function parseShapeYaml(text: string): ShapeFile {
	const { top, source } = documentOf(text);
	if (top === null) refuse(null, "the file is empty");
	const fields = fieldsOf(source, top, TOP_FIELDS, "");
	const shape = requiredText(source, fields, "shape");
	const useWhen = useWhenOf(source, fields);
	const roles = rolesOf(source, fields);
	const combineEntry = fields.get("combine");
	const combine = combineEntry === undefined ? undefined : textOf(source, combineEntry.value ?? combineEntry.key, "combine");
	if (combine !== undefined && !Object.hasOwn(roles, combine)) refuse(lineOf(source, combineEntry!.value ?? combineEntry!.key), 'the field "combine" must reference a declared role');
	const limits = limitsOf(source, fields);
	return { shape, useWhen, roles, ...(combine === undefined ? {} : { combine }), ...(limits === undefined ? {} : { limits }) };
}

/** List valid `.yaml`/`.yml` shape files in `dir`, sorted by `name`, skipping invalid files without leaking contents. */
export async function listShapeFiles(dir: string): Promise<ShapeSummary[]> {
	let entries;
	try {
		entries = await readdir(dir, { withFileTypes: true });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
		throw error;
	}
	const summaries: ShapeSummary[] = [];
	for (const entry of entries) {
		if (!entry.isFile() || !/\.ya?ml$/i.test(entry.name)) continue;
		try {
			const parsed = parseShapeYaml(await readFile(join(dir, entry.name), "utf8"));
			summaries.push({ name: entry.name.replace(/\.ya?ml$/i, ""), shape: parsed.shape, useWhen: parsed.useWhen });
		} catch {
			// Skip invalid shape files cleanly so secret contents or malformed files never leak into listings.
		}
	}
	return summaries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
