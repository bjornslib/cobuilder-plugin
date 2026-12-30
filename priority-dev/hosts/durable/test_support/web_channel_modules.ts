import type { Harness } from "@earendil-works/pi-durable";
import { exportOf } from "./host_modules.ts";
import type { PolicySource } from "./policy_source_modules.ts";

/**
 * The pinned contract of engineer_channels/ (slice 16, the web page).
 *
 * web_channel.ts: `webAnswer(req, token)` reads one answer of the page. A POST with the header `Authorization: Bearer <token>` and the JSON body
 * `{ text, requestId, childId? }` gives the content for the orchestrator (with `childId`, the content names the team lead that it is about) and the
 * request id `web:<requestId>`. A missing or wrong token, another method, a blank text, or a bad body gives null. The token compare is constant-time.
 */
export type WebAnswer = (req: Request, token: string) => Promise<{ content: string; requestId: string } | null> | { content: string; requestId: string } | null;

export const loadWebAnswer = () => exportOf<WebAnswer>("../engineer_channels/web_channel.ts", "webAnswer");

/** One message of the orchestrator conversation, as `/api/state` gives it. `kind` is "engineer" for an input of the engineer. `time` is ms since the epoch. */
export type StateMessage = { kind: string; sender: string; time: number; text: string };

/** One team lead that the host started. `status` is one of "working", "stopped", "done", "lost link", "unknown", since `since`. `line`, `contextPercent`, and `cost` are openrig slice 26; null means unknown. `lastStopAt` is null before its first stop. */
export type StateTeamLead = { id: string; task: string; status: string; since?: number | null; line?: string; contextPercent?: number | null; cost?: number | null; lastActivity: number | null; openItems: number; lastStopAt?: number | null; turnRunning?: boolean };

/** One open attention item: the fields of `AttentionItem`, plus the steer text, the reason, a number, and a time (ms since the epoch). */
export type StateAttention = {
	childId: string;
	level: string;
	verdict: string;
	ruleId: string;
	actionHash: string;
	readingHash: string;
	text: string;
	reason: string;
	number: number;
	time: number;
};

/** The JSON of `GET /api/state`. `answerSwitch` is there when the gateway has a policy source (policy-deciders slice 1). */
export type WebPageState = { messages: StateMessage[]; teamLeads: StateTeamLead[]; attention: StateAttention[]; answerSwitch?: string };

/**
 * web_gateway.ts: `serveWebPage(options)` starts one node:http server on `hostname` (default 127.0.0.1) and `port` (0 picks a free port).
 *   - `GET /` and the files that the page loads: the static files of `web_page/`, which never hold the token. Nothing outside `web_page/` is served.
 *   - `GET /api/state`: 401 without the Bearer token, else `WebPageState` as JSON.
 *   - `POST /api/answer`: 401 without the Bearer token (and no input), else `webAnswer` and one `admitHostInput` to the orchestrator.
 *   - `POST /api/policy` (policy-deciders slice 2): 401 without the Bearer token, 400 for a body that is not `{ answers: boolean }`, 409 when the
 *     answer switch is `custom` or `error`, each with the file untouched. Else `policy.setAnswers(answers, "engineer")` and 200 `{ answerSwitch }`.
 * It resolves when the server listens, with the URL of the page (`http://127.0.0.1:<port>/`), the port, and `close`.
 */
export type WebPageHost = { harness: Harness; orchestratorId: string };

export type ServeWebPageOptions = { host: WebPageHost; storeFile: string; token: string; port: number; hostname?: string; policy?: PolicySource };

export type WebGateway = { url: string; port: number; close(): Promise<void> };

export type ServeWebPage = (options: ServeWebPageOptions) => Promise<WebGateway>;

export const loadServeWebPage = () => exportOf<ServeWebPage>("../engineer_channels/web_gateway.ts", "serveWebPage");

/** The section ids of `ui-spec.jsonc` that the page holds. `tab-bar` shows only in the narrow layout, so it is not in this list. */
export const PAGE_SECTION_IDS = ["header", "host-banner", "team-leads", "since-you-last-looked", "grab-bar", "conversation", "done-on-its-own"];

/** The ids that a page script names: `getElementById("x")` and `querySelector("#x")` / `querySelectorAll("#x")`. */
export function idsNamedBy(script: string): string[] {
	const ids = new Set<string>();
	for (const found of script.matchAll(/getElementById\(\s*["'`]([\w-]+)["'`]\s*\)/g)) ids.add(found[1] as string);
	for (const found of script.matchAll(/querySelector(?:All)?\(\s*["'`]#([\w-]+)/g)) ids.add(found[1] as string);
	return [...ids];
}

/** The ids that the elements of an HTML text carry. */
export function idsOf(html: string): Set<string> {
	return new Set([...html.matchAll(/\sid\s*=\s*["']([\w-]+)["']/g)].map((found) => found[1] as string));
}

/** The `src` of each `<script type="module">` of an HTML text. */
export function moduleScriptsOf(html: string): string[] {
	return [...html.matchAll(/<script\b[^>]*>/g)]
		.map((found) => found[0])
		.filter((tag) => /type\s*=\s*["']module["']/.test(tag))
		.flatMap((tag) => /src\s*=\s*["']([^"']+)["']/.exec(tag)?.[1] ?? []);
}

/** The relative module specifiers that a script imports (`import ... from "./x.js"`, `import "./x.js"`). */
export function relativeImportsOf(script: string): string[] {
	return [...script.matchAll(/(?:from|import)\s*["'](\.{1,2}\/[^"']+)["']/g)].map((found) => found[1] as string);
}
