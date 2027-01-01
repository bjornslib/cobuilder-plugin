/** A secret match found in an added diff line, without exposing the secret value. */
export type SecretFinding = { file: string; kind: string };

const MIN_SECRET_LENGTH = 8;

const TOKEN_PATTERNS: readonly { kind: string; pattern: RegExp }[] = [
	{ kind: "openai-token", pattern: /(?<![A-Za-z0-9_-])sk-[A-Za-z0-9_-]{16,}/ },
	{ kind: "nvidia-token", pattern: /(?<![A-Za-z0-9_-])nvapi-[A-Za-z0-9_-]{16,}/ },
	{ kind: "github-token", pattern: /(?<![A-Za-z0-9_])ghp_[A-Za-z0-9]{20,}/ },
	{ kind: "github-pat-token", pattern: /(?<![A-Za-z0-9_])github_pat_[A-Za-z0-9_]{20,}/ },
	{ kind: "aws-access-key", pattern: /(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}(?![0-9A-Z])/ },
];

function parseTargetFile(line: string): string | null {
	if (line === "+++ /dev/null") return "";
	if (!line.startsWith("+++ ")) return null;
	const raw = line.slice(4).trim().replace(/^"|"$/g, "");
	return raw.startsWith("b/") ? raw.slice(2) : raw;
}

function scanAddedLine(content: string, secrets: readonly string[]): string[] {
	const kinds: string[] = [];
	for (const secret of secrets) {
		if (content.includes(secret)) {
			kinds.push("known-secret");
			break;
		}
	}
	for (const { kind, pattern } of TOKEN_PATTERNS) {
		if (pattern.test(content)) kinds.push(kind);
	}
	return kinds;
}

/**
 * Scan added lines (`+...`) of a unified `diffText` for known secrets (>= 8 chars) and
 * common token prefixes without ever including matched secret values in returned findings.
 */
export function scanCommitDiff(diffText: string, knownSecrets: readonly string[]): SecretFinding[] {
	const secrets = knownSecrets.filter((value) => value.length >= MIN_SECRET_LENGTH);
	const findings: SecretFinding[] = [];
	const seen = new Set<string>();
	let currentFile = "";

	for (const line of diffText.split("\n")) {
		if (line.startsWith("diff --git ")) {
			currentFile = "";
			continue;
		}
		const parsed = parseTargetFile(line);
		if (parsed !== null) {
			currentFile = parsed;
			continue;
		}
		if (!line.startsWith("+") || line.startsWith("+++") || currentFile === "") continue;
		for (const kind of scanAddedLine(line.slice(1), secrets)) {
			const key = `${currentFile}\0${kind}`;
			if (seen.has(key)) continue;
			seen.add(key);
			findings.push({ file: currentFile, kind });
		}
	}
	return findings;
}
