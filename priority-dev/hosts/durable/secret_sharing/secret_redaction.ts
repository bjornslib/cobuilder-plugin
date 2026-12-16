/** A secret value: a bare string is a host key value, shown as `[secret]`. A named value is shown as `[secret:NAME]`. */
export type SecretValue = string | { name: string; value: string };

export type Redactor = { redact(text: string): string; add(values: SecretValue[]): void };

/** A value of fewer than this many characters is never redacted: it would match too much ordinary text. */
export const MIN_SECRET_LENGTH = 8;

/** The name of the key variables that the host holds itself. */
export const DEFAULT_KEY_NAMES = ["OPENROUTER_API_KEY", "OLLAMA_API_KEY"];

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The forms of one value in a text: as it is, and as it sits inside a JSON string, as in a line of a session file. */
const formsOf = (value: string) => [...new Set([value, JSON.stringify(value).slice(1, -1)])];

/**
 * A redactor that holds the host key values named in `keyNames` and set in `env` (default process.env), and the values that `add` gives it.
 * `redact` turns each occurrence of a held value into its marker in one pass, the longest value first.
 */
export function createRedactor(o: { env?: Record<string, string | undefined>; keyNames?: string[] } = {}): Redactor {
	const markers = new Map<string, string>();
	let pattern: RegExp | undefined;
	const add = (values: SecretValue[]) => {
		for (const secret of values) {
			const { value, marker } = typeof secret === "string" ? { value: secret, marker: "[secret]" } : { value: secret.value, marker: `[secret:${secret.name}]` };
			if (value.length < MIN_SECRET_LENGTH) continue;
			for (const form of formsOf(value)) markers.set(form, marker);
		}
		const forms = [...markers.keys()].sort((a, b) => b.length - a.length);
		pattern = forms.length === 0 ? undefined : new RegExp(forms.map(escapeRegExp).join("|"), "g");
	};
	const env = o.env ?? process.env;
	add((o.keyNames ?? DEFAULT_KEY_NAMES).flatMap((name) => (env[name] === undefined ? [] : [env[name] as string])));
	return {
		add,
		redact: (text) => (pattern === undefined ? text : text.replace(pattern, (found) => markers.get(found) as string)),
	};
}

/** A copy of `value` with `redact` applied to each string in it, at any depth. Keys, numbers, and the shape stay. */
export function redactStrings<T>(redact: (text: string) => string, value: T): T {
	if (typeof value === "string") return redact(value) as T;
	if (Array.isArray(value)) return value.map((item) => redactStrings(redact, item)) as T;
	if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redactStrings(redact, item)])) as T;
	return value;
}
