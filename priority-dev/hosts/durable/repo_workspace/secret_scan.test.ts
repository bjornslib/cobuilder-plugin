import { describe, expect, it } from "vitest";

// Slice 12, "The host pushes the commits of a team lead" (epic ensemble-shapes/S4).
// Contract tests for `scanCommitDiff(diffText, knownSecrets)` in `repo_workspace/secret_scan.ts`.

type SecretFinding = { file: string; kind: string };
type ScanCommitDiff = (diffText: string, knownSecrets: readonly string[]) => SecretFinding[];
type SecretScanModule = { scanCommitDiff: ScanCommitDiff };

const SECRET_SCAN_SPECIFIER = "./secret_scan.ts";

async function loadScanCommitDiff(): Promise<ScanCommitDiff> {
	// Dynamic variable specifier keeps vitest collection clean and fails strictly on assertions before Slice 12 exists.
	const mod = (await import(/* @vite-ignore */ SECRET_SCAN_SPECIFIER).catch(() => null)) as Partial<SecretScanModule> | null;
	expect(mod, "repo_workspace/secret_scan.ts must exist").not.toBeNull();
	expect(typeof mod!.scanCommitDiff, "secret_scan.ts must export scanCommitDiff").toBe("function");
	return mod!.scanCommitDiff!;
}

describe("scanCommitDiff contract", () => {
	it("detects exact matches of learned vault and .env secret values (>= 8 chars) in added lines without echoing the value", async () => {
		const scanCommitDiff = await loadScanCommitDiff();
		const vaultSecret = "vault-live-token-9f3a77c1";
		const envSecret = "env-db-pass-5d8e41ab07";
		const diffText = [
			"diff --git a/src/config.ts b/src/config.ts",
			"index 1111111..2222222 100644",
			"--- a/src/config.ts",
			"+++ b/src/config.ts",
			"@@ -1,2 +1,4 @@",
			" export const port = 3000;",
			`+export const apiToken = "${vaultSecret}";`,
			" export const host = 'localhost';",
			"diff --git a/src/db.ts b/src/db.ts",
			"new file mode 100644",
			"index 0000000..3333333",
			"--- /dev/null",
			"+++ b/src/db.ts",
			"@@ -0,0 +1,2 @@",
			`+const password = '${envSecret}';`,
			"+export default password;",
		].join("\n");

		const findings = scanCommitDiff(diffText, [vaultSecret, envSecret]);

		expect(findings).toHaveLength(2);
		expect(findings).toEqual(
			expect.arrayContaining([
				{ file: "src/config.ts", kind: expect.any(String) },
				{ file: "src/db.ts", kind: expect.any(String) },
			]),
		);
		for (const finding of findings) {
			expect(finding.kind.trim().length).toBeGreaterThan(0);
		}
		const serialized = JSON.stringify(findings);
		expect(serialized).not.toContain(vaultSecret);
		expect(serialized).not.toContain(envSecret);
	});

	it("ignores short knownSecrets values (< 8 chars)", async () => {
		const scanCommitDiff = await loadScanCommitDiff();
		const diffText = [
			"diff --git a/src/app.ts b/src/app.ts",
			"--- a/src/app.ts",
			"+++ b/src/app.ts",
			"@@ -1 +1,2 @@",
			" export const ok = true;",
			'+export const tag = "short7!";',
		].join("\n");

		const findings = scanCommitDiff(diffText, ["short7!", "abc", "1234567"]);
		expect(findings).toEqual([]);
	});

	it.each([
		["OpenAI-style sk- token", "sk-proj-abc1234567890xyz987654"],
		["NVIDIA nvapi- token", "nvapi-AbCdEfGhIjKlMnOpQrStUvWxYz1234567890"],
		["GitHub classic ghp_ token", "ghp_1234567890abcdefghijklmnopqrstuvwxyz"],
		["GitHub fine-grained github_pat_ token", "github_pat_11AAAAAA00000000000000_abcdefghijklmnopqrstuvwxyz123456"],
		["AWS access key AKIA token", "AKIAIOSFODNN7EXAMPLE"],
	])("detects known token pattern (%s) in added lines without leaking the token", async (_label, token) => {
		const scanCommitDiff = await loadScanCommitDiff();
		const diffText = [
			"diff --git a/src/creds.ts b/src/creds.ts",
			"new file mode 100644",
			"--- /dev/null",
			"+++ b/src/creds.ts",
			"@@ -0,0 +1 @@",
			`+export const secret = "${token}";`,
		].join("\n");

		const findings = scanCommitDiff(diffText, []);

		expect(findings).toHaveLength(1);
		expect(findings[0]!.file).toBe("src/creds.ts");
		expect(findings[0]!.kind.trim().length).toBeGreaterThan(0);
		expect(JSON.stringify(findings)).not.toContain(token);
	});

	it("ignores removed lines (-...), context lines, diff headers, and clean code", async () => {
		const scanCommitDiff = await loadScanCommitDiff();
		const knownSecret = "vault-removed-secret-9988";
		const diffText = [
			"diff --git a/docs/ghp_1234567890abcdefghijklmnopqrstuvwxyz.md b/docs/ghp_1234567890abcdefghijklmnopqrstuvwxyz.md",
			"index 1111111..2222222 100644",
			"--- a/docs/ghp_1234567890abcdefghijklmnopqrstuvwxyz.md",
			"+++ b/docs/ghp_1234567890abcdefghijklmnopqrstuvwxyz.md",
			"@@ -1,4 +1,4 @@ sk-proj-header1234567890abcdef",
			` ${knownSecret}`,
			`-const oldVault = "${knownSecret}";`,
			'-const oldGh = "ghp_1234567890abcdefghijklmnopqrstuvwxyz";',
			'-const oldAws = "AKIAIOSFODNN7EXAMPLE";',
			'-const oldNv = "nvapi-AbCdEfGhIjKlMnOpQrStUvWxYz1234567890";',
			'+const cleanValue = "ordinary-non-secret-config";',
			"+export const count = 42;",
		].join("\n");

		const findings = scanCommitDiff(diffText, [knownSecret]);
		expect(findings).toEqual([]);
	});

	it("deduplicates repeated findings of the same (file, kind) while keeping distinct files separate", async () => {
		const scanCommitDiff = await loadScanCommitDiff();
		const knownSecret = "vault-dup-secret-11223344";
		const ghpToken = "ghp_1234567890abcdefghijklmnopqrstuvwxyz";
		const diffText = [
			"diff --git a/src/one.ts b/src/one.ts",
			"--- a/src/one.ts",
			"+++ b/src/one.ts",
			"@@ -1 +1,5 @@",
			`+const a = "${knownSecret}";`,
			`+const b = "${knownSecret}";`,
			`+const c = "${ghpToken}";`,
			`+const d = "${ghpToken}";`,
			"diff --git a/src/two.ts b/src/two.ts",
			"--- a/src/two.ts",
			"+++ b/src/two.ts",
			"@@ -1 +1,2 @@",
			`+const e = "${knownSecret}";`,
		].join("\n");

		const findings = scanCommitDiff(diffText, [knownSecret]);

		const oneKnown = findings.filter((f) => f.file === "src/one.ts");
		const twoKnown = findings.filter((f) => f.file === "src/two.ts");
		expect(twoKnown).toHaveLength(1);
		// In src/one.ts, repeated occurrences of the same secret/kind are deduplicated (at most 1 per (file, kind)).
		const pairKeys = findings.map((f) => `${f.file}::${f.kind}`);
		expect(new Set(pairKeys).size).toBe(pairKeys.length);
		// src/one.ts had both a known secret and a ghp_ token (so 1 or 2 deduplicated kinds, never 4).
		expect(oneKnown.length).toBeGreaterThanOrEqual(1);
		expect(oneKnown.length).toBeLessThanOrEqual(2);
		expect(JSON.stringify(findings)).not.toContain(knownSecret);
		expect(JSON.stringify(findings)).not.toContain(ghpToken);
	});
});
