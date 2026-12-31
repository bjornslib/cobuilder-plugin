// The config file of the host as a source: its values with a hash of its bytes, a save that keeps its comments, and the log of the saves (ADR-0060).
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { Document, isMap, parseDocument, type YAMLMap } from "yaml";
import { configText, emptyConfig, FALLBACKS_KEY, type HostConfig, MODEL_FIELDS, MODEL_KEYS, type ModelField, parseConfig } from "./config_file.ts";
import { replaceFile } from "./replace_file.ts";
import { expandAliases, expandMerges, removeKey, setKey, setList } from "./yaml_edits.ts";

export type ConfigRead = { config: HostConfig; hash: string; error?: string };
/** One save. `changed` names each model field that differs, "teamLeadFallbacks", and "repos". */
export type ConfigChange = { time: number; author: "engineer"; changed: string[] };

export type ConfigSource = {
	read(): ConfigRead;
	/** Writes `next.models`, `next.teamLeadFallbacks`, and `next.repos`. "changed": the file is no longer the one of `baseHash`. "refused": nothing is written, and `refused` gets the cause. */
	save(next: HostConfig, baseHash: string, refused?: (cause: string) => void): "saved" | "changed" | "refused";
	/** The newest first. */
	changes(limit: number): ConfigChange[];
};

/** The text of the file, or undefined with no file. */
function textOf(file: string): string | undefined {
	try {
		return readFileSync(file, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
		throw error;
	}
}

/** A bad file gives no value, also not its good ones, and `error` says the cause. No file gives no value, no error, and the hash "". */
function readText(file: string): ConfigRead & { text?: string } {
	let text: string | undefined;
	let hash = "";
	try {
		text = configText(file);
		if (text === undefined) return { config: emptyConfig(), hash };
		hash = createHash("sha256").update(text).digest("hex");
		return { config: parseConfig(text), hash, text };
	} catch (error) {
		return { config: emptyConfig(), hash, error: `${file}: ${error instanceof Error ? error.message : String(error)}` };
	}
}

function changedFields(before: HostConfig, next: HostConfig): string[] {
	const changed: string[] = MODEL_FIELDS.filter((field) => before.models[field] !== next.models[field]);
	if (!isDeepStrictEqual(before.teamLeadFallbacks ?? [], next.teamLeadFallbacks ?? [])) changed.push("teamLeadFallbacks");
	return JSON.stringify(before.repos) === JSON.stringify(next.repos) ? changed : [...changed, "repos"];
}

/** The text of the file with the values of `changed`. It edits the parsed document, so each comment and `repo_access` stay. */
function editedText(text: string | undefined, next: HostConfig, changed: string[]): string {
	const document = text === undefined ? new Document({ version: 1 }) : parseDocument(text);
	expandAliases(document);
	// `parseConfig` accepted the text, so the document is a map.
	const root = document.contents as YAMLMap;
	const fields = MODEL_FIELDS.filter((field) => changed.includes(field));
	const fallbacks = changed.includes("teamLeadFallbacks");
	if (fields.length > 0 || fallbacks) editModels(document, root, next, fields, fallbacks);
	if (changed.includes("repos")) setList(document, root, "repos", next.repos);
	const edited = document.toString({ lineWidth: 0 });
	return text?.includes("\r\n") ? edited.replace(/\r?\n/g, "\r\n") : edited;
}

/** Each value of the new text that is not the asked one: the last guard against an edit that changes more, or less. */
function wrongValues(text: string, before: HostConfig, next: HostConfig): string[] {
	const after = parseConfig(text);
	const wrong: string[] = MODEL_FIELDS.filter((field) => after.models[field] !== next.models[field]).map((field) => `models.${MODEL_KEYS[field]}`);
	if (!isDeepStrictEqual(after.teamLeadFallbacks ?? [], next.teamLeadFallbacks ?? [])) wrong.push(`models.${FALLBACKS_KEY}`);
	if (!isDeepStrictEqual(after.repos, next.repos)) wrong.push("repos");
	if (!isDeepStrictEqual(after.repoAccess, before.repoAccess)) wrong.push("repo_access");
	return wrong;
}

function editModels(document: Document, root: YAMLMap, next: HostConfig, fields: ModelField[], fallbacks: boolean): void {
	if (!isMap(root.get("models"))) setKey(document, root, "models", {});
	const models = root.get("models") as YAMLMap;
	expandMerges(models);
	for (const field of fields) {
		if (next.models[field] === undefined) removeKey(document, models, MODEL_KEYS[field]);
		else setKey(document, models, MODEL_KEYS[field], next.models[field]);
	}
	if (fallbacks) {
		const { teamLeadFallbacks = [] } = next;
		if (teamLeadFallbacks.length === 0) removeKey(document, models, FALLBACKS_KEY);
		else setList(document, models, FALLBACKS_KEY, teamLeadFallbacks);
	}
	if (models.items.length === 0) removeKey(document, root, "models");
}

/** Writes the edited text, or nothing. It gives the cause when it wrote nothing. */
function write(file: string, current: ConfigRead & { text?: string }, next: HostConfig, changed: string[]): string | undefined {
	try {
		const text = editedText(current.text, next, changed);
		const wrong = wrongValues(text, current.config, next);
		if (wrong.length > 0) return `The edit of the file would give another value than asked for ${wrong.join(", ")}`;
		replaceFile(file, text);
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
}

/** The save is done by now, so a log that takes no line does not fail it. */
function logChange(changesFile: string, change: ConfigChange): void {
	try {
		appendFileSync(changesFile, `${JSON.stringify(change)}\n`);
	} catch (error) {
		console.error(`The change of the config file is not logged: ${error instanceof Error ? error.message : String(error)}`);
	}
}

export function openConfigSource(o: { file: string; changesFile: string; now(): number }): ConfigSource {
	const { file, changesFile } = o;
	return {
		read() {
			const { text: _text, ...read } = readText(file);
			return read;
		},
		save(next, baseHash, refused) {
			const current = readText(file);
			if (current.hash !== baseHash) return "changed";
			const changed = current.error === undefined ? changedFields(current.config, next) : [];
			if (current.error === undefined && changed.length === 0) return "saved";
			const cause = current.error ?? write(file, current, next, changed);
			if (cause !== undefined) {
				refused?.(current.error ?? `${file}: ${cause}`);
				return "refused";
			}
			logChange(changesFile, { time: o.now(), author: "engineer", changed });
			return "saved";
		},
		changes(limit) {
			const lines = (textOf(changesFile) ?? "").split("\n").filter(Boolean);
			return lines.slice(-limit).reverse().map((line) => JSON.parse(line) as ConfigChange);
		},
	};
}
