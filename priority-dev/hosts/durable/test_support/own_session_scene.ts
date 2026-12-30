// openrig-borrowings slice 25: the web page of a real oversight host with a real vault redactor, real programs, and the session files of its team leads.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { onTestFinished } from "vitest";
import { serveWebPage } from "../engineer_channels/web_gateway.ts";
import { createRedactor } from "../secret_sharing/secret_redaction.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { bearer, type ConversationEntry, type Redact, TOKEN } from "./conversation_view_scene.ts";
import { realPort } from "./real_machine.ts";
import { scriptedModel, SCRIPTED_MODEL } from "./scripted_model.ts";

export type OwnBody = { entries: ConversationEntry[]; note?: string; error?: string };
type Options = Parameters<typeof startOversightHost>[0];

/**
 * One host with one team lead for each of `sessions`: `team-lead-1`, `team-lead-2`, and so on. The session file of each holds its text. `vault` holds the
 * files of the vault, which the redactor of the host learns at the start. `redact` replaces the redact function of the page.
 */
export async function ownSessionScene(sessions: string[], o: { vault?: Record<string, string>; codingHarness?: Options["codingHarness"]; redact?: Redact } = {}) {
	const dir = await mkdtemp(join(tmpdir(), "own-session-"));
	onTestFinished(() => rm(dir, { recursive: true, force: true }));
	const vaultDir = join(dir, "vault");
	await mkdir(vaultDir);
	for (const [name, value] of Object.entries(o.vault ?? {})) await writeFile(join(vaultDir, name), `${value}\n`);
	const files = sessions.map((_, at) => join(dir, `team-lead-${at + 1}.jsonl`));
	for (const [at, text] of sessions.entries()) await writeFile(files[at]!, text);
	let started = 0;
	const host = await startOversightHost({
		storeFile: join(dir, "store.sqlite"),
		model: SCRIPTED_MODEL,
		models: scriptedModel().models,
		route: {
			start: async () => ({ childId: `team-lead-${++started}`, sessionFile: files[started - 1]! }),
			onStop: () => {},
			steer: async () => "queued",
			restart: async () => {},
		},
		ports: realPort().port,
		notifier: { send: async () => {} },
		secrets: { vaultDir, redactor: createRedactor({ env: {} }) },
		...(o.codingHarness === undefined ? {} : { codingHarness: o.codingHarness }),
	});
	onTestFinished(() => host.harness.close(BACKGROUND_CONTEXT));
	for (let at = 0; at < sessions.length; at++) await host.startTeamLead(`task ${at + 1}`);
	const gateway = await serveWebPage({ host, storeFile: join(dir, "store.sqlite"), token: TOKEN, port: 0, redact: o.redact ?? host.redact });
	onTestFinished(() => gateway.close());
	const base = `http://127.0.0.1:${gateway.port}`;
	const get = (path: string, token?: string) => fetch(`${base}${path}`, { headers: bearer(token) });
	/** The answer of the own session route: status 200, and its body. */
	const own = async (id = "team-lead-1", after?: number): Promise<OwnBody> => {
		const res = await get(`/api/conversation/${encodeURIComponent(id)}?src=own${after === undefined ? "" : `&after=${after}`}`);
		const body = await res.text();
		if (res.status !== 200) throw new Error(`GET own session of ${id} gave ${res.status}: ${body}`);
		return JSON.parse(body) as OwnBody;
	};
	return { dir, files, host, base, get, own };
}
