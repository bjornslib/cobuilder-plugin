/**
 * Orchestrator tools `list_shapes` and `start_shape` (epic-S3-design.md, Slice 9).
 * Lists valid shape YAML files and launches shape roles through the unified `start_team_lead` path.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineTool } from "@earendil-works/pi-durable";
import { arr, int, map, obj, oneOf, opt, str } from "@earendil-works/pi-schema";
import type { ModelCheck } from "../host_config/model_check.ts";
import { escapeAttribute, escapeData } from "../stop_delivery/team_lead_data_quote.ts";
import { listShapeFiles, parseShapeYaml, type ShapeFile } from "../team_file/shape_file.ts";
import { REFUSED_DETAILS } from "../team_lead_oversight/refused_call_guard.ts";
import { type AccessMode, type LaunchRole, parseLaunchInput, type WorkspaceMode } from "./launch_spec.ts";
import { findStart, recordStart, type StartTeamLeadDeps } from "./start_team_lead_tool.ts";

type RoleOverride = { models?: string[]; count?: number; task?: string; workspace?: WorkspaceMode; sharedWith?: string; access?: AccessMode; repo?: string; baseCommit?: string };

export type ShapeToolsDeps = {
	shapesDir?: string;
	modelCheck?: ModelCheck;
	start: StartTeamLeadDeps["start"];
	lead: StartTeamLeadDeps["lead"];
	harness: StartTeamLeadDeps["harness"];
	now: StartTeamLeadDeps["now"];
	allowStart?: StartTeamLeadDeps["allowStart"];
};

const SAFE_SHAPE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const TOP_ARG_KEYS = new Set(["shape", "task", "overrides", "repo"]);
const OVERRIDE_KEYS = new Set(["roles"]);
const ROLE_OVERRIDE_KEYS = new Set(["models", "count", "task", "workspace", "sharedWith", "access", "repo", "baseCommit"]);

const ROLE_OVERRIDE_SCHEMA = obj(
	{ models: opt(arr(str())), count: opt(int()), task: opt(str()), workspace: opt(oneOf(["own", "shared-one-writer", "shared-multi-writer"])), sharedWith: opt(str()), access: opt(oneOf(["read-write", "read"])), repo: opt(str()), baseCommit: opt(str()) },
	{ open: true },
);

const START_SHAPE_PARAMETERS = obj(
	{ shape: str(), task: str(), repo: opt(str()), overrides: opt(obj({ roles: opt(map(ROLE_OVERRIDE_SCHEMA)) }, { open: true })) },
	{ open: true },
);

function assertClosedKeys(objValue: Record<string, unknown>, allowed: Set<string>, label: string): void {
	for (const key of Object.keys(objValue)) {
		if (!allowed.has(key)) throw new Error(`Unknown ${label} field: ${key}`);
	}
}

async function loadShape(shapesDir: string, shapeName: string): Promise<ShapeFile> {
	if (!SAFE_SHAPE_NAME.test(shapeName) || shapeName.includes("..")) throw new Error(`Invalid shape name: ${shapeName}`);
	const base = resolve(shapesDir);
	for (const ext of [".yaml", ".yml"]) {
		const candidate = resolve(base, `${shapeName}${ext}`);
		const rel = relative(base, candidate);
		if (rel.startsWith("..") || rel === "") throw new Error(`Invalid shape name: ${shapeName}`);
		try {
			return parseShapeYaml(await readFile(candidate, "utf8"));
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
			throw error;
		}
	}
	throw new Error(`Unknown shape: ${shapeName}`);
}

function parseOverrides(raw: unknown, shapeFile: ShapeFile): Record<string, RoleOverride> {
	if (raw === undefined) return {};
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("overrides must be an object");
	const objVal = raw as Record<string, unknown>;
	assertClosedKeys(objVal, OVERRIDE_KEYS, "overrides");
	if (objVal.roles === undefined) return {};
	if (typeof objVal.roles !== "object" || objVal.roles === null || Array.isArray(objVal.roles)) throw new Error("overrides.roles must be an object");
	const out: Record<string, RoleOverride> = {};
	for (const [roleName, entry] of Object.entries(objVal.roles as Record<string, unknown>)) {
		if (!Object.hasOwn(shapeFile.roles, roleName)) throw new Error(`Unknown role in overrides: ${roleName}`);
		if (typeof entry !== "object" || entry === null || Array.isArray(entry)) throw new Error(`overrides.roles.${roleName} must be an object`);
		const ov = entry as Record<string, unknown>;
		assertClosedKeys(ov, ROLE_OVERRIDE_KEYS, `overrides.roles.${roleName}`);
		if (ov.count !== undefined && (typeof ov.count !== "number" || !Number.isInteger(ov.count) || ov.count < 1)) {
			throw new Error(`overrides.roles.${roleName}.count must be a positive integer`);
		}
		out[roleName] = ov as RoleOverride;
	}
	return out;
}

type PlannedLaunch = { roleName: string; instance: number; launch: LaunchRole };

function planLaunches(shapeFile: ShapeFile, task: string, repo: string | undefined, overrides: Record<string, RoleOverride>): PlannedLaunch[] {
	const planned: PlannedLaunch[] = [];
	for (const [roleName, spec] of Object.entries(shapeFile.roles)) {
		const ov = overrides[roleName];
		const count = ov?.count ?? spec.count;
		const resolvedRepo = ov?.repo ?? repo;
		const launch = parseLaunchInput({
			role: roleName,
			task: ov?.task ?? task,
			models: ov?.models ?? spec.models,
			workspace: ov?.workspace ?? spec.workspace,
			access: ov?.access ?? spec.access ?? "read-write",
			...(ov?.sharedWith === undefined ? {} : { sharedWith: ov.sharedWith }),
			...(resolvedRepo === undefined ? {} : { repo: resolvedRepo }),
			...(ov?.baseCommit === undefined ? {} : { baseCommit: ov.baseCommit }),
		});
		for (let instance = 0; instance < count; instance += 1) planned.push({ roleName, instance, launch });
	}
	return planned;
}

async function checkAllModels(planned: PlannedLaunch[], modelCheck: ModelCheck | undefined): Promise<void> {
	if (modelCheck === undefined) return;
	const checked = new Set<string>();
	for (const item of planned) {
		for (const model of item.launch.models ?? []) {
			if (checked.has(model)) continue;
			checked.add(model);
			const cause = await modelCheck("teamLead", model);
			if (cause !== null) throw new Error(cause);
		}
	}
}

function formatLeadBlock(lead: { childId: string; name: string; address: string; access?: string }, roleName: string, task: string): string {
	return [
		`<team-lead-data childId="${escapeAttribute(lead.childId)}">`,
		`started: ${escapeData(lead.childId)}`,
		`name: ${escapeData(lead.name)}`,
		`address: ${escapeData(lead.address)}`,
		`role: ${escapeData(roleName)}`,
		...(lead.access === undefined ? [] : [escapeData(lead.access)]),
		`task: ${escapeData(task)}`,
		"</team-lead-data>",
	].join("\n");
}

/** The orchestrator tool `list_shapes`: lists valid shape files in `shapesDir`. */
export function listShapesTool(shapesDir: string | undefined) {
	return defineTool({
		name: "list_shapes",
		description: "List available team shapes (name, shape, useWhen) from the configured shapes directory.",
		parameters: obj({}),
		replay: "safe",
		execute: async () => ({ output: [{ type: "text" as const, text: shapesDir === undefined ? "[]" : JSON.stringify(await listShapeFiles(shapesDir), null, 2) }] }),
	});
}

/** The orchestrator tool `start_shape`: validates shape YAML, overrides, models, and budget, then starts each role via `start_team_lead`. */
export function startShapeTool(d: ShapeToolsDeps) {
	return defineTool({
		name: "start_shape",
		description: "Start all roles of a named shape YAML file for a task, with optional per-role overrides (models, count, task, workspace, access).",
		parameters: START_SHAPE_PARAMETERS,
		replay: "unsafe",
		execute: async (args, api, context) => {
			let terminate = false;
			try {
				if (d.allowStart !== undefined && !(await d.allowStart(String(api.conversationId)))) {
					terminate = true;
					throw new Error("The goal reached its cost target, so no team lead can start.");
				}
				assertClosedKeys(args as Record<string, unknown>, TOP_ARG_KEYS, "start_shape");
				if (d.shapesDir === undefined) throw new Error("No shapes directory is configured");
				if (typeof args.shape !== "string" || args.shape.trim() === "") throw new Error("shape must be a non-empty string");
				if (typeof args.task !== "string" || args.task.trim() === "") throw new Error("task must be a non-empty string");
				const shapeFile = await loadShape(d.shapesDir, args.shape);
				const overrides = parseOverrides(args.overrides, shapeFile);
				const repo = typeof args.repo === "string" && args.repo !== "" ? args.repo : undefined;
				const planned = planLaunches(shapeFile, args.task, repo, overrides);
				await checkAllModels(planned, d.modelCheck);
				const ownerId = String(api.conversationId);
				const baseKey = createHash("sha256").update(JSON.stringify([ownerId, shapeFile.shape, args.task, repo ?? "", overrides])).digest("hex");
				const blocks: string[] = [];
				for (const { roleName, instance, launch } of planned) {
					const roleKey = `shape:${baseKey}:${roleName}:${instance}`;
					const stored = await findStart(d.harness(), roleKey);
					const lead = stored !== undefined ? await d.lead(stored.childId) : await (async () => {
						const { task, ...rest } = launch;
						const started = await d.start(task, { conversationId: api.conversationId, context, key: roleKey }, { ...rest, name: roleName });
						await d.harness().commit((tx) => recordStart(tx, roleKey, { childId: started.childId, task, startedAt: d.now(), orchestratorId: ownerId }), BACKGROUND_CONTEXT);
						return started;
					})();
					blocks.push(formatLeadBlock(lead, roleName, launch.task));
				}
				return { output: [{ type: "text" as const, text: blocks.join("\n") }] };
			} catch (error) {
				const text = ['<team-lead-data childId="">', "started: none", `failure: ${escapeData(error instanceof Error ? error.message : String(error))}`, "</team-lead-data>"].join("\n");
				return { output: [{ type: "text" as const, text }], details: REFUSED_DETAILS, ...(terminate ? { control: { terminate: true } } : {}) };
			}
		},
	});
}
