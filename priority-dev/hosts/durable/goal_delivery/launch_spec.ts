import { modelRef } from "../conversation_host/orchestrator_model.ts";

export type WorkspaceMode = "own" | "shared-one-writer" | "shared-multi-writer";
export type AccessMode = "read-write" | "read";

export type LaunchRole = {
	role: string;
	task: string;
	models?: string[];
	workspace?: WorkspaceMode;
	sharedWith?: string;
	access?: AccessMode;
	repo?: string;
	baseCommit?: string;
};

const WORKSPACE_MODES = new Set<WorkspaceMode>(["own", "shared-one-writer", "shared-multi-writer"]);
const ACCESS_MODES = new Set<AccessMode>(["read-write", "read"]);
const ALLOWED_FIELDS = new Set(["role", "task", "models", "workspace", "sharedWith", "access", "repo", "baseCommit", "name"]);

function nonEmptyString(value: unknown, field: string): string {
	if (typeof value !== "string" || value.trim() === "") throw new Error(`${field} must be a non-empty string`);
	return value;
}

function parseModels(raw: unknown): string[] | undefined {
	if (raw === undefined) return undefined;
	if (!Array.isArray(raw) || raw.length === 0) throw new Error("models must be a non-empty array of provider/modelId strings");
	for (const entry of raw) {
		if (typeof entry !== "string") throw new Error("models entries must be provider/modelId strings");
		const { provider, modelId } = modelRef(entry);
		if (provider.trim() === "" || modelId.trim() === "") throw new Error(`model must be "provider/modelId", got "${entry}"`);
	}
	return [...raw];
}

function parseRole(raw: Record<string, unknown>): string {
	if (raw.role !== undefined) return nonEmptyString(raw.role, "role");
	if (raw.name === undefined) return "lead";
	if (typeof raw.name !== "string") throw new Error("name must be a string");
	return raw.name.trim() === "" ? "lead" : raw.name;
}

function parseWorkspace(raw: unknown): WorkspaceMode {
	if (raw === undefined) return "own";
	if (typeof raw !== "string" || !WORKSPACE_MODES.has(raw as WorkspaceMode)) throw new Error(`Invalid workspace: ${String(raw)}`);
	return raw as WorkspaceMode;
}

function parseAccess(raw: unknown): AccessMode {
	if (raw === undefined) return "read-write";
	if (typeof raw !== "string" || !ACCESS_MODES.has(raw as AccessMode)) throw new Error(`Invalid access: ${String(raw)}`);
	return raw as AccessMode;
}

/** Validate closed launch arguments (`LaunchRole` or legacy `{ task, name?, repo? }`) and normalize defaults. */
export function parseLaunchInput(raw: unknown): LaunchRole {
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("Launch input must be an object");
	const obj = raw as Record<string, unknown>;
	for (const key of Object.keys(obj)) {
		if (!ALLOWED_FIELDS.has(key)) throw new Error(`Unknown field: ${key}`);
	}
	const task = nonEmptyString(obj.task, "task");
	const role = parseRole(obj);
	const workspace = parseWorkspace(obj.workspace);
	const access = parseAccess(obj.access);
	const sharedWith = obj.sharedWith === undefined ? undefined : nonEmptyString(obj.sharedWith, "sharedWith");
	if (workspace.startsWith("shared-") && sharedWith === undefined) throw new Error(`sharedWith is required when workspace is ${workspace}`);
	const models = parseModels(obj.models);
	if (obj.repo !== undefined && typeof obj.repo !== "string") throw new Error("repo must be a string");
	const repo = typeof obj.repo === "string" && obj.repo !== "" ? obj.repo : undefined;
	const baseCommit = obj.baseCommit === undefined ? undefined : nonEmptyString(obj.baseCommit, "baseCommit");
	return {
		role,
		task,
		workspace,
		access,
		...(models === undefined ? {} : { models }),
		...(sharedWith === undefined ? {} : { sharedWith }),
		...(repo === undefined ? {} : { repo }),
		...(baseCommit === undefined ? {} : { baseCommit }),
	};
}
