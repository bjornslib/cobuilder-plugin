// The config file of the host as a source: its values with a hash of its bytes, a save that keeps its comments, and the log of the saves (ADR-0060).
import { createHash } from "node:crypto";
import { appendFileSync, chmodSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { Document, isMap, parseDocument, type YAMLMap } from "yaml";
import { configText, emptyConfig, type HostConfig, MODEL_FIELDS, MODEL_KEYS, type ModelField, parseConfig } from "./config_file.ts";
import { removeKey, setKey, setList } from "./yaml_edits.ts";

export type ConfigRead = { config: HostConfig; hash: string; error?: string };
/** One save. `changed` names each model field that differs, and "repos". */
export type ConfigChange = { time: number; author: "engineer"; changed: string[] };

export type ConfigSource = {
	read(): ConfigRead;
	/** Writes `next.models` and `next.repos`. "changed": the file is no longer the one of `baseHash`. "refused": the file is bad, or `next` is no valid config. */
	save(next: HostConfig, baseHash: string): "saved" | "changed" | "refused";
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
	return JSON.stringify(before.repos) === JSON.stringify(next.repos) ? changed : [...changed, "repos"];
}

/** The text of the file with the values of `changed`. It edits the parsed document, so each comment and `repo_access` stay. */
function editedText(text: string | undefined, next: HostConfig, changed: string[]): string {
	const document = text === undefined ? new Document({ version: 1 }) : parseDocument(text);
	// `parseConfig` accepted the text, so the document is a map.
	const root = document.contents as YAMLMap;
	const fields = MODEL_FIELDS.filter((field) => changed.includes(field));
	if (fields.length > 0) editModels(document, root, next, fields);
	if (changed.includes("repos")) setList(document, root, "repos", next.repos);
	return document.toString({ lineWidth: 0 });
}

function editModels(document: Document, root: YAMLMap, next: HostConfig, fields: ModelField[]): void {
	if (!isMap(root.get("models"))) setKey(document, root, "models", {});
	const models = root.get("models") as YAMLMap;
	for (const field of fields) {
		if (next.models[field] === undefined) removeKey(document, models, MODEL_KEYS[field]);
		else setKey(document, models, MODEL_KEYS[field], next.models[field]);
	}
	if (models.items.length === 0) removeKey(document, root, "models");
}

/** The permission bits of `file`, or undefined with no file. */
function modeOf(file: string): number | undefined {
	const found = statSync(file, { throwIfNoEntry: false });
	return found === undefined ? undefined : found.mode & 0o7777;
}

/** A temporary file beside `file` takes its place, so a reader never gets half a file. The new file has the mode of the old one. */
function replaceFile(file: string, text: string): void {
	const temporary = `${file}.${process.pid}.tmp`;
	const mode = modeOf(file);
	try {
		// Closed until it has the mode of the old file, so no other user reads it in between.
		writeFileSync(temporary, text, mode === undefined ? {} : { mode: 0o600 });
		if (mode !== undefined) chmodSync(temporary, mode);
		renameSync(temporary, file);
	} finally {
		rmSync(temporary, { force: true });
	}
}

export function openConfigSource(o: { file: string; changesFile: string; now(): number }): ConfigSource {
	const { file, changesFile } = o;
	return {
		read() {
			const { text: _text, ...read } = readText(file);
			return read;
		},
		save(next, baseHash) {
			const current = readText(file);
			if (current.hash !== baseHash) return "changed";
			if (current.error !== undefined) return "refused";
			const changed = changedFields(current.config, next);
			if (changed.length === 0) return "saved";
			const text = editedText(current.text, next, changed);
			try {
				parseConfig(text);
			} catch {
				return "refused";
			}
			replaceFile(file, text);
			appendFileSync(changesFile, `${JSON.stringify({ time: o.now(), author: "engineer", changed } satisfies ConfigChange)}\n`);
			return "saved";
		},
		changes(limit) {
			const lines = (textOf(changesFile) ?? "").split("\n").filter(Boolean);
			return lines.slice(-limit).reverse().map((line) => JSON.parse(line) as ConfigChange);
		},
	};
}
