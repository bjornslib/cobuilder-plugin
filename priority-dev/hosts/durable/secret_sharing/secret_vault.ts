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
 * Before a team lead starts: read the vault files of `names`, and teach `redactor` each value as `{ name, value }`.
 * A name that the vault does not hold throws an error that names it, and the redactor learns nothing.
 */
export async function learnSecrets(ports: ProcessPort, o: { vaultDir: string; redactor: Redactor }, names: string[]): Promise<void> {
	if (names.length === 0) return;
	const { values, missing } = await readVaultSecrets(ports, { vaultDir: o.vaultDir, names });
	if (missing.length > 0) throw new Error(`The vault holds no secret ${missing.join(", ")}`);
	o.redactor.add(Object.entries(values).map(([name, value]) => ({ name, value })));
}

/**
 * The value of each `NAME=value` line of a dotenv text. `export` and one pair of quotes around the value are dropped. A comment or another line gives nothing,
 * and so does a model setting of the host (`PRIORITY_..._MODEL`): a model name is not a secret.
 */
export function dotenvValues(text: string): string[] {
	const values: string[] = [];
	for (const line of text.split("\n")) {
		const found = /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*=(.*?)\r?$/.exec(line);
		if (found !== null && !/^\s*(?:export\s+)?PRIORITY_[A-Z_]+_MODEL=/.test(line)) values.push((found[1] as string).replace(/^(["'])(.*)\1$/, "$2"));
	}
	return values;
}

/** The names that the vault folder holds. Empty when the machine has no such folder. */
async function vaultNames(ports: ProcessPort, vaultDir: string): Promise<string[]> {
	const listing = await ports.run(["ls", vaultDir], { cwd: ".", timeoutMs: CAT_TIMEOUT_MS });
	return listing.exitCode === 0 ? listing.stdout.split("\n").filter((name) => SECRET_NAME.test(name)) : [];
}

/** Throws an error that names each of `names` that the vault does not hold. It reads no value. */
export async function checkVaultHolds(ports: ProcessPort, vaultDir: string, names: string[]): Promise<void> {
	if (names.length === 0) return;
	const held = new Set(await vaultNames(ports, vaultDir));
	const missing = names.filter((name) => !held.has(name));
	if (missing.length > 0) throw new Error(`The vault holds no secret ${missing.join(", ")}`);
}

/**
 * When the host starts: teach `redactor` every vault file as `{ name, value }` and every value of the dotenv file `envFile` as a host key value.
 * A folder or a file that the machine does not have adds nothing, and nothing here fails the start.
 */
export async function learnWholeVault(ports: ProcessPort, o: { vaultDir: string; envFile?: string; redactor: Redactor }): Promise<void> {
	try {
		const { values } = await readVaultSecrets(ports, { vaultDir: o.vaultDir, names: await vaultNames(ports, o.vaultDir) });
		o.redactor.add(Object.entries(values).map(([name, value]) => ({ name, value })));
		if (o.envFile === undefined) return;
		const env = await ports.run(["cat", o.envFile], { cwd: ".", timeoutMs: CAT_TIMEOUT_MS });
		if (env.exitCode === 0) o.redactor.add(dotenvValues(env.stdout));
	} catch {
		// the machine did not answer: the start goes on, and a team lead start learns the values that it names
	}
}
