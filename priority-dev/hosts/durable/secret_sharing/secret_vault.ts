import type { ProcessPort } from "../../../core/host_ports.ts";
import type { Redactor } from "./secret_redaction.ts";

/** The NAME of a vault secret, and of a model key variable: capitals, digits, and underscores, with a capital first. */
export const SECRET_NAME = /^[A-Z][A-Z0-9_]*$/;

const CAT_TIMEOUT_MS = 60_000;
const REFERENCE = /(?<![A-Za-z0-9_])secret:([A-Z][A-Z0-9_]*)(?![A-Za-z0-9_])/g;

/** The NAME of each `secret:NAME` in a goal or a steer, in the order of first use, once each. */
export function secretNames(text: string): string[] {
	return [...new Set([...text.matchAll(REFERENCE)].map((match) => match[1] as string))];
}

/**
 * Read the vault file `<vaultDir>/<NAME>` of each name on the machine of the team leads, with one `cat` for each. The value is the text of the file
 * without its final line break. A name whose `cat` exits with a non-zero code is `missing`.
 */
export async function readVaultSecrets(ports: ProcessPort, o: { vaultDir: string; names: string[] }): Promise<{ values: Record<string, string>; missing: string[] }> {
	const values: Record<string, string> = {};
	const missing: string[] = [];
	for (const name of o.names) {
		const run = await ports.run(["cat", `${o.vaultDir}/${name}`], { cwd: ".", timeoutMs: CAT_TIMEOUT_MS });
		if (run.exitCode === 0) values[name] = run.stdout.replace(/\n$/, "");
		else missing.push(name);
	}
	return { values, missing };
}

/**
 * Before a team lead starts: read the vault files that its task names, and teach `redactor` each value as `{ name, value }`.
 * A name that the vault does not hold throws an error that names it, and the redactor learns nothing.
 */
export async function learnSecrets(ports: ProcessPort, o: { vaultDir: string; redactor: Redactor }, task: string): Promise<void> {
	const names = secretNames(task);
	if (names.length === 0) return;
	const { values, missing } = await readVaultSecrets(ports, { vaultDir: o.vaultDir, names });
	if (missing.length > 0) throw new Error(`The vault holds no secret ${missing.join(", ")}`);
	o.redactor.add(Object.entries(values).map(([name, value]) => ({ name, value })));
}
