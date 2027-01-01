import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Slice 9, "A YAML file describes a shape" (epic ensemble-shapes/S3).
// Tests parseShapeYaml and listShapeFiles in team_file/shape_file.ts:
// closed schema, normalization to ShapeFile, refusal of repo/repos/secret/secrets/steps/Check:
// and unknown keys with field name + 1-based line number (without leaking values), and directory listing.

type WorkspaceMode = "own" | "shared-one-writer" | "shared-multi-writer";
type AccessMode = "read-write" | "read";

type ShapeRoleSpec = {
	count: number;
	models: string[];
	workspace: WorkspaceMode;
	access?: AccessMode;
};

type ShapeFile = {
	shape: string;
	useWhen: string;
	roles: Record<string, ShapeRoleSpec>;
	combine?: string;
	limits?: { reviewRounds?: number };
};

type ShapeListEntry = {
	name: string;
	shape: string;
	useWhen: string;
};

type ShapeFileModule = {
	parseShapeYaml(text: string): ShapeFile;
	listShapeFiles(dir: string): Promise<ShapeListEntry[]>;
};

const SHAPE_FILE_SPECIFIER = "./shape_file.ts";

async function loadShapeFileModule(): Promise<ShapeFileModule> {
	// Variable specifier keeps a missing module as a failing assertion rather than an import/collection crash.
	const mod = (await import(/* @vite-ignore */ SHAPE_FILE_SPECIFIER).catch(() => null)) as Partial<ShapeFileModule> | null;
	expect(mod, "team_file/shape_file.ts must exist").not.toBeNull();
	expect(typeof mod!.parseShapeYaml, "shape_file.ts must export parseShapeYaml").toBe("function");
	expect(typeof mod!.listShapeFiles, "shape_file.ts must export listShapeFiles").toBe("function");
	return mod as ShapeFileModule;
}

const HIDDEN = "zq9-hidden-shape-secret-7731";

const BLOCKS = {
	shape: "shape: builder-reviewer",
	use_when: "use_when: Code changes that need a second opinion",
	roles: [
		"roles:",
		"  builder:  { count: 1, models: [prov/model-a, prov/model-b], workspace: own }",
		"  reviewer: { count: 1, models: [prov/model-c], workspace: own, access: read }",
	].join("\n"),
	combine: "combine: builder",
	limits: "limits: { review_rounds: 2 }",
};

/** Full valid shape YAML. Line numbers: shape 1, use_when 2, roles 3, builder 4, reviewer 5, combine 6, limits 7. */
function shapeYaml(changes: Partial<Record<keyof typeof BLOCKS, string | null>> = {}): string {
	return `${Object.values({ ...BLOCKS, ...changes })
		.filter((block) => block !== null)
		.join("\n")}\n`;
}

async function refusal(text: string): Promise<string> {
	const { parseShapeYaml } = await loadShapeFileModule();
	try {
		parseShapeYaml(text);
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
	expect.unreachable(`parseShapeYaml accepted invalid shape YAML:\n${text}`);
}

async function refusedAt(text: string, line: number | null, ...words: string[]): Promise<void> {
	const message = await refusal(text);
	for (const word of words) expect(message).toContain(word);
	if (line !== null) expect(message).toMatch(new RegExp(`\\bline ${line}\\b`, "i"));
	expect(message).not.toContain(HIDDEN);
}

describe("parseShapeYaml valid shapes & normalization", () => {
	it("parses a full builder-reviewer shape YAML into normalized ShapeFile", async () => {
		const { parseShapeYaml } = await loadShapeFileModule();
		const parsed = parseShapeYaml(shapeYaml());
		expect(parsed.shape).toBe("builder-reviewer");
		expect(parsed.useWhen).toBe("Code changes that need a second opinion");
		expect(parsed.combine).toBe("builder");
		expect(parsed.limits).toEqual({ reviewRounds: 2 });
		expect(Object.keys(parsed.roles)).toEqual(["builder", "reviewer"]);
		expect(parsed.roles.builder).toMatchObject({
			count: 1,
			models: ["prov/model-a", "prov/model-b"],
			workspace: "own",
		});
		expect(parsed.roles.builder?.access === undefined || parsed.roles.builder?.access === "read-write").toBe(true);
		expect(parsed.roles.reviewer).toEqual({
			count: 1,
			models: ["prov/model-c"],
			workspace: "own",
			access: "read",
		});
	});

	it("parses minimal shape without optional combine and limits, and supports shared workspace modes and count > 1", async () => {
		const { parseShapeYaml } = await loadShapeFileModule();
		const yaml = [
			"shape: fan-out-review",
			"use_when: Independent parts with shared review",
			"roles:",
			"  worker:",
			"    count: 3",
			"    models: [prov/w1]",
			"    workspace: shared-multi-writer",
			"    access: read-write",
			"  observer:",
			"    count: 1",
			"    models: [prov/o1]",
			"    workspace: shared-one-writer",
			"    access: read",
			"",
		].join("\n");
		const parsed = parseShapeYaml(yaml);
		expect(parsed).toEqual({
			shape: "fan-out-review",
			useWhen: "Independent parts with shared review",
			roles: {
				worker: { count: 3, models: ["prov/w1"], workspace: "shared-multi-writer", access: "read-write" },
				observer: { count: 1, models: ["prov/o1"], workspace: "shared-one-writer", access: "read" },
			},
		});
		expect(parsed.combine).toBeUndefined();
		expect(parsed.limits).toBeUndefined();
	});
});

describe("parseShapeYaml forbidden fields (repo, repos, secret, secrets, steps, Check:)", () => {
	it.each([
		["repo", `repo: acme/${HIDDEN}`],
		["repos", `repos: [acme/${HIDDEN}]`],
		["secret", `secret: ${HIDDEN}`],
		["secrets", `secrets: [${HIDDEN}]`],
		["steps", `steps: [clone, ${HIDDEN}]`],
		["check", `check: "echo ${HIDDEN}"`],
		["Check", `Check: "echo ${HIDDEN}"`],
	])("refuses top-level forbidden field %s with field name and line number", async (field, lineText) => {
		await refusedAt(`${shapeYaml()}${lineText}\n`, 8, field);
	});

	it.each([
		["repo", `repo: acme/${HIDDEN}`],
		["repos", `repos: [acme/${HIDDEN}]`],
		["secret", `secret: ${HIDDEN}`],
		["secrets", `secrets: [${HIDDEN}]`],
		["steps", `steps: [${HIDDEN}]`],
		["check", `check: "echo ${HIDDEN}"`],
	])("refuses forbidden field %s inside a role with field name and line number", async (field, entry) => {
		const roles = [
			"roles:", // line 3
			"  builder:", // line 4
			"    count: 1", // line 5
			"    models: [prov/model-a]", // line 6
			"    workspace: own", // line 7
			`    ${entry}`, // line 8
		].join("\n");
		await refusedAt(shapeYaml({ roles }), 8, field);
	});

	it.each([
		["Check:", "Check: npm test"],
		["secret:", `Use secret:${HIDDEN} first.`],
		["repo:", `Clone repo:acme/${HIDDEN} first.`],
	])("refuses %s inside multiline use_when with exact 1-based line number", async (marker, badLine) => {
		const useWhen = [
			"use_when: |-", // line 2
			`  Use when needed ${HIDDEN}.`, // line 3
			`  ${badLine}`, // line 4
		].join("\n");
		const message = await refusal(shapeYaml({ use_when: useWhen }));
		expect(message).toMatch(/\bline 4\b/i);
		expect(message.toLowerCase()).toContain(marker.toLowerCase());
		expect(message).not.toContain(HIDDEN);
	});
});

describe("parseShapeYaml closed schema (unknown keys)", () => {
	it.each(["goal", "version", "env", "teamLead", "extra_field", "priorityMode"])(
		"refuses unknown top-level field %s with field name and line number",
		async (field) => {
			await refusedAt(`${shapeYaml()}${field}: ${HIDDEN}\n`, 8, field);
		},
	);

	it("names exact line when unknown top-level field appears early", async () => {
		await refusedAt(shapeYaml({ use_when: `unknown_top: ${HIDDEN}\nuse_when: Second opinion` }), 2, "unknown_top");
	});

	it.each(["task", "sharedWith", "env", "command", "extraRoleKey"])(
		"refuses unknown role key %s inside a role with field name and line number",
		async (field) => {
			const roles = [
				"roles:", // line 3
				"  builder:", // line 4
				"    count: 1", // line 5
				"    models: [prov/model-a]", // line 6
				"    workspace: own", // line 7
				`    ${field}: ${HIDDEN}`, // line 8
			].join("\n");
			await refusedAt(shapeYaml({ roles }), 8, field);
		},
	);

	it.each(["max_tokens", "timeout", "budget_usd", "extraLimit"])(
		"refuses unknown limits key %s with field name and line number",
		async (field) => {
			const limits = [
				"limits:", // line 7
				"  review_rounds: 2", // line 8
				`  ${field}: 10`, // line 9
			].join("\n");
			await refusedAt(shapeYaml({ limits }), 9, field);
		},
	);
});

describe("parseShapeYaml required fields and value validation", () => {
	it.each(["shape", "use_when", "roles"] as const)("refuses missing required field %s", async (field) => {
		await refusedAt(shapeYaml({ [field]: null }), null, field);
	});

	it.each([
		["empty map", "roles: {}"],
		["list instead of map", `roles:\n  - ${HIDDEN}`],
		["scalar instead of map", `roles: ${HIDDEN}`],
	])("refuses roles that is %s", async (_what, roles) => {
		await refusedAt(shapeYaml({ roles }), 3, "roles");
	});

	it.each([
		["zero", "0"],
		["negative", "-1"],
		["non-integer", "1.5"],
		["string", `"1"`],
	])("refuses %s count inside a role with field name and line number", async (_what, count) => {
		const roles = [
			"roles:", // line 3
			"  builder:", // line 4
			`    count: ${count}`, // line 5
			"    models: [prov/model-a]", // line 6
			"    workspace: own", // line 7
		].join("\n");
		await refusedAt(shapeYaml({ roles }), 5, "count");
	});

	it.each(["shared", "local", "temp", "123"])("refuses invalid workspace %s with field name and line number", async (workspace) => {
		const roles = [
			"roles:", // line 3
			"  builder:", // line 4
			"    count: 1", // line 5
			"    models: [prov/model-a]", // line 6
			`    workspace: ${workspace}`, // line 7
		].join("\n");
		await refusedAt(shapeYaml({ roles }), 7, "workspace");
	});

	it.each(["write", "admin", "read-only", "true"])("refuses invalid access %s with field name and line number", async (access) => {
		const roles = [
			"roles:", // line 3
			"  reviewer:", // line 4
			"    count: 1", // line 5
			"    models: [prov/model-c]", // line 6
			"    workspace: own", // line 7
			`    access: ${access}`, // line 8
		].join("\n");
		await refusedAt(shapeYaml({ roles }), 8, "access");
	});

	it.each([
		["empty array", "[]"],
		["string instead of list", `"prov/model-a"`],
		["empty string entry", `[""]`],
		["missing slash", `["no-slash"]`],
		["empty modelId", `["prov/"]`],
		["empty provider", `["/model-a"]`],
		["numeric entry", "[123]"],
	])("refuses invalid models (%s) with field name and line number", async (_what, models) => {
		const roles = [
			"roles:", // line 3
			"  builder:", // line 4
			"    count: 1", // line 5
			`    models: ${models}`, // line 6
			"    workspace: own", // line 7
		].join("\n");
		await refusedAt(shapeYaml({ roles }), 6, "models");
	});

	it("refuses combine referencing a role not present in roles", async () => {
		await refusedAt(shapeYaml({ combine: "combine: ghost-role" }), 6, "combine");
	});

	it.each(["0", "-2", "1.5", `"two"`])("refuses invalid limits.review_rounds (%s)", async (rounds) => {
		const limits = [
			"limits:", // line 7
			`  review_rounds: ${rounds}`, // line 8
		].join("\n");
		await refusedAt(shapeYaml({ limits }), 8, "review_rounds");
	});

	it.each([
		["empty file", ""],
		["non-map root list", `- ${HIDDEN}\n`],
		["duplicate top-level key", `${shapeYaml()}shape: duplicate\n`],
		["second YAML document", `${shapeYaml()}---\nshape: second\n`],
	])("refuses %s cleanly without leaking values", async (_what, text) => {
		await refusedAt(text, null);
	});
});

describe("listShapeFiles", () => {
	let dir: string;

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "shape-files-"));
	});

	afterEach(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	it("returns { name, shape, useWhen }[] sorted by name for .yaml and .yml files and ignores non-YAML files", async () => {
		const { listShapeFiles } = await loadShapeFileModule();
		await writeFile(
			join(dir, "solo.yml"),
			"shape: solo\nuse_when: Single focused change\nroles:\n  lead: { count: 1, models: [prov/m1], workspace: own }\n",
		);
		await writeFile(join(dir, "builder-reviewer.yaml"), shapeYaml());
		await writeFile(join(dir, "README.md"), "# Shapes\n");
		await writeFile(join(dir, "notes.txt"), "ignore me\n");
		await writeFile(join(dir, "other.json"), '{"shape":"ignored"}\n');
		await mkdir(join(dir, "subdir.yaml"));

		const list = await listShapeFiles(dir);
		expect(list).toEqual([
			{ name: "builder-reviewer", shape: "builder-reviewer", useWhen: "Code changes that need a second opinion" },
			{ name: "solo", shape: "solo", useWhen: "Single focused change" },
		]);
	});

	it("returns [] for an empty directory", async () => {
		const { listShapeFiles } = await loadShapeFileModule();
		expect(await listShapeFiles(dir)).toEqual([]);
	});

	it("handles invalid shape files in the directory cleanly without leaking secret values", async () => {
		const { listShapeFiles } = await loadShapeFileModule();
		await writeFile(join(dir, "builder-reviewer.yaml"), shapeYaml());
		await writeFile(
			join(dir, "bad-secret.yaml"),
			[
				"shape: bad-secret",
				"use_when: Should be refused",
				"roles:",
				"  builder: { count: 1, models: [prov/a], workspace: own }",
				`secrets: [${HIDDEN}]`,
				"",
			].join("\n"),
		);

		try {
			const list = await listShapeFiles(dir);
			expect(list).toEqual([{ name: "builder-reviewer", shape: "builder-reviewer", useWhen: "Code changes that need a second opinion" }]);
			expect(JSON.stringify(list)).not.toContain(HIDDEN);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			expect(message).toContain("secrets");
			expect(message).toMatch(/\bline 5\b/i);
			expect(message).not.toContain(HIDDEN);
		}
	});
});
