// The config file of the host as a source: its values with a hash of its bytes, a save that keeps its comments, and the log of the saves (ADR-0060).
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { Document, isMap, parseDocument } from "yaml";
import { emptyConfig, type HostConfig, MODEL_FIELDS, MODEL_KEYS, parseConfig } from "./config_file.ts";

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
		text = textOf(file);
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
	if (!isMap(document.get("models"))) document.set("models", document.createNode({}));
	for (const field of MODEL_FIELDS.filter((candidate) => changed.includes(candidate))) {
		const path = ["models", MODEL_KEYS[field]];
		if (next.models[field] === undefined) document.deleteIn(path);
		else document.setIn(path, next.models[field]);
	}
	const models = document.get("models");
	if (isMap(models) && models.items.length === 0) document.delete("models");
	if (changed.includes("repos")) document.set("repos", document.createNode(next.repos));
	return document.toString({ lineWidth: 0 });
}

/** A temporary file beside `file` takes its place, so a reader never gets half a file. */
function replaceFile(file: string, text: string): void {
	const temporary = `${file}.${process.pid}.tmp`;
	try {
		writeFileSync(temporary, text);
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
