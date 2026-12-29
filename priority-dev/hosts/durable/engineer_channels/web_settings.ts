// The settings of the web page: `settings` of GET /api/state, and POST /api/settings, which writes the models to the config file of the host (ADR-0060).
import { MODEL_FIELDS, type ModelField } from "../host_config/config_file.ts";
import type { ConfigChange, ConfigRead, ConfigSource } from "../host_config/config_source.ts";
import type { ModelCheck } from "../host_config/model_check.ts";
import type { HostModelSources, SourcedModel } from "../model_settings/host_models.ts";

/** `fallback`: the model of each role that the file does not set, with its source. A sub agent takes the model of the team lead. `noSandbox`: the host runs its team leads with no sandbox, so no sub agent model reaches them. */
export type PageSettings = { source: ConfigSource; check: ModelCheck; fallback: Pick<HostModelSources, "orchestrator" | "teamLead">; noSandbox?: boolean };

/** The value that the file sets, when it sets one, and the model in use with its source. */
export type StateModel = SourcedModel & { value?: string };

export type StateSettings = { hash: string; error?: string; models: Record<ModelField, StateModel>; repos: string[]; changes: ConfigChange[]; noSandbox?: true };

const SHOWN_CHANGES = 20;

export function settingsState({ source, fallback, noSandbox }: PageSettings, read: ConfigRead = source.read()): StateSettings {
	const { config, hash, error } = read;
	const inUse = (field: ModelField, other: SourcedModel): StateModel => {
		const value = config.models[field];
		return value === undefined ? other : { value, model: value, source: "config" };
	};
	const teamLead = inUse("teamLead", fallback.teamLead);
	const models = { orchestrator: inUse("orchestrator", fallback.orchestrator), teamLead, subAgent: inUse("subAgent", { model: teamLead.model, source: teamLead.source }) };
	return { hash, ...(error === undefined ? {} : { error }), models, repos: config.repos, changes: source.changes(SHOWN_CHANGES), ...(noSandbox ? { noSandbox: true } : {}) };
}

export type SettingsReply = { status: number; body: { error?: string; field?: ModelField; settings?: StateSettings } };

type Change = { hash: string; models: Partial<Record<ModelField, string>> };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The change of the body, or the text that says what is wrong with it. The schema is closed. */
function changeOf(text: string): Change | string {
	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		body = null;
	}
	if (!isObject(body)) return "The change must be a JSON object.";
	const unknown = Object.keys(body).find((key) => key !== "hash" && key !== "models");
	if (unknown !== undefined) return `Unknown field ${unknown}`;
	const { hash, models } = body;
	if (typeof hash !== "string") return "The change needs the hash that the page read.";
	if (!isObject(models)) return "The change needs models.";
	for (const [field, model] of Object.entries(models)) {
		if (!MODEL_FIELDS.includes(field as ModelField)) return `Unknown field models.${field}`;
		if (typeof model !== "string" || !/^[^/\s]+\/\S+$/.test(model)) return `models.${field} must be provider/model`;
	}
	return { hash, models: models as Change["models"] };
}

/** The first new value that the check refuses. A value that the file holds already is not checked: a shared file can name a model that this host does not list. */
async function refusedModel(check: ModelCheck, before: Change["models"], next: Change["models"]) {
	for (const field of MODEL_FIELDS) {
		const model = next[field];
		if (model === undefined || model === before[field]) continue;
		const error = await check(field, model);
		if (error !== null) return { field, error };
	}
	return undefined;
}

/** `POST /api/settings`, with the body `{ hash, models }`. A model that the body leaves out is removed from the file. It writes all the values or none. */
export async function saveSettings(settings: PageSettings, text: string): Promise<SettingsReply> {
	const change = changeOf(text);
	if (typeof change === "string") return { status: 400, body: { error: change } };
	const conflict = (read: ConfigRead): SettingsReply => ({ status: 409, body: { error: read.error ?? "The config file changed since the page read it.", settings: settingsState(settings, read) } });
	const read = settings.source.read();
	if (read.error !== undefined || read.hash !== change.hash) return conflict(read);
	const refused = await refusedModel(settings.check, read.config.models, change.models);
	if (refused !== undefined) return { status: 400, body: refused };
	const saved = settings.source.save({ ...read.config, models: change.models }, change.hash);
	if (saved !== "saved") return conflict(settings.source.read());
	return { status: 200, body: { settings: settingsState(settings) } };
}
