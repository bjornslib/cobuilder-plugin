// The entry of the web page: the token, the link to the host, the header, and the team leads. It reads GET /api/state, posts answers to /api/answer,
// and posts the Allow and Deny presses on an attention item to /api/item, and posts the answer switch to /api/policy.
// The Settings tab (settings_pane.js) shows `settings` of the state, and posts a save to /api/settings.
// The team file button (team_file_dialog.js) posts the text of a picked file to /api/team-file, and Start this job to /api/team-file/confirm.
// The Conversations tab reads GET /api/conversations and GET /api/conversation/<id>, and opens on the fragment #conv=<id>&entry=<n>, or #conv=<id>&src=own&entry=<n>.
// The Board tab (board_pane.js) opens on the fragment #board or #board&thread=<id>. The board is read on every poll, so the tab count stays current.
import { mountAnswerSwitch } from "./answer_switch.js";
import { mountBoardPane } from "./board_pane.js";
import { mountCentreSplit } from "./centre_split.js";
import { mountChatPane } from "./chat_pane.js";
import { mountClosedItems } from "./closed_items.js";
import { mountConversationPane } from "./conversation_pane.js";
import { mountCostField } from "./cost_field.js";
import { mountDayReportView } from "./day_report_view.js";
import { mountDigestPane } from "./digest_pane.js";
import { clock, element } from "./page_dom.js";
import { mountSettingsPane } from "./settings_pane.js";
import { leadRow } from "./lead_row.js";
import { ACK_MS, firstTeamLead, linkStatus, LONG_TIMEOUT_MS, orderTeamLeads, POLL_MS, retryWait, SEND_TIMEOUT_MS } from "./page_rules.js";
import { mountTeamFileDialog } from "./team_file_dialog.js";

const TOKEN_KEY = "priority.pageToken";
const VISIT_KEY = "priority.lastVisit.";
const VIEWS = { work: "page-main", conversations: "conv-view", board: "board-view", dayreport: "day-view", settings: "settings-view" };
/** An Allow on a grant item answers only when the team lead started, with its clone. */
const PRESS_TIMEOUT_MS = 5 * 60_000;
/** How often the page redraws the host pill and the reconnect count. */
const LINK_CHECK_MS = 1_000;
/** --hold-leave: a tab that stays hidden this long counts as leaving the view (P2). */
const LEAVE_MS = 60_000;

const link = { openedAt: Date.now(), lastAnswerAt: null, tries: 0, wasDown: false, backUntil: 0, nextTryAt: 0, refused: false };
let state = { messages: [], teamLeads: [], attention: [], orchestrators: [], startCards: [] };
let selected;
let view = { openedAt: Date.now(), visitedAt: null };

/** The token comes once in the URL fragment (#token=...) or from the form, and stays in the session storage of this tab only. */
function takeToken() {
	const fragment = new URLSearchParams(location.hash.slice(1));
	const fromUrl = fragment.get("token");
	if (fromUrl) {
		sessionStorage.setItem(TOKEN_KEY, fromUrl);
		fragment.delete("token");
		history.replaceState(null, "", `${location.pathname}${fragment.size > 0 ? `#${fragment}` : ""}`);
	}
	return sessionStorage.getItem(TOKEN_KEY);
}

function showGate(text, askToken) {
	teamFile.close();
	for (const id of Object.values(VIEWS)) document.getElementById(id).hidden = true;
	document.getElementById("page-gate").hidden = false;
	document.getElementById("gate-text").textContent = text;
	document.getElementById("token-form").hidden = !askToken;
}

const canSend = () => linkStatus({ ...link, now: Date.now() }) === "on";

async function api(path, init = {}, timeout = SEND_TIMEOUT_MS) {
	const res = await fetch(path, { signal: AbortSignal.timeout(timeout), ...init, headers: { ...init.headers, authorization: `Bearer ${sessionStorage.getItem(TOKEN_KEY)}` } });
	if (res.status === 401) {
		link.refused = true;
		sessionStorage.removeItem(TOKEN_KEY);
		showGate("The host refused this page. Open the link again.", false);
	}
	return res;
}

async function post(body) {
	try {
		const res = await api("/api/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
		return res.ok;
	} catch {
		return false;
	}
}

/** Press Allow, Deny, Raise, or Stop on an attention item. Resolves with the outcome of the host, or null when the host did not take the press. `onReason` gets the reason of a press that the host refuses for good. */
async function press(actionHash, decision, onReason, usd) {
	try {
		const payload = usd === undefined ? { actionHash, decision } : { actionHash, decision, usd };
		const res = await api("/api/item", { signal: AbortSignal.timeout(PRESS_TIMEOUT_MS), method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
		if (!res.ok) return null;
		const { outcome, reason } = await res.json();
		if (reason !== undefined) onReason(reason);
		return outcome;
	} catch {
		return null;
	}
}

/** Confirm or reject a proposed start card. Resolves with `{ outcome, reason }`, or null on failure. */
async function confirmStart(body) {
	try {
		const res = await api("/api/start-card", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
		if (!res.ok) return null;
		const { outcome, reason } = await res.json();
		return outcome === undefined ? null : { outcome, ...(reason === undefined ? {} : { reason }) };
	} catch {
		return null;
	}
}
/** Set the answer switch of the host. Resolves with its new state, or null when the host refused the change or did not answer. */
async function setAnswers(answers) {
	try {
		const res = await api("/api/policy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers }) });
		return res.ok ? (await res.json()).answerSwitch : null;
	} catch {
		return null;
	}
}

/** Save the settings. Resolves with the status and the body of the answer, or null when the host did not answer. */
async function saveSettings(body) {
	try {
		const res = await api("/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, LONG_TIMEOUT_MS);
		return { status: res.status, body: await res.json() };
	} catch {
		return null;
	}
}

/** Save or clear the goal cost target. Resolves with `{ status, body }`, or null when the host did not answer. */
async function saveCostTarget(body) {
	try {
		const res = await api("/api/cost-target", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
		return { status: res.status, body: await res.json() };
	} catch {
		return null;
	}
}

/** One POST of the team file dialog. Resolves the status and the parsed JSON of the answer, or null when the host did not answer. */
async function postTeamFile(path, type, body) {
	try {
		const res = await api(path, { method: "POST", headers: { "content-type": type }, body }, LONG_TIMEOUT_MS);
		return { status: res.status, body: await res.json() };
	} catch {
		return null;
	}
}

const sendTeamFile = (text) => postTeamFile("/api/team-file", "application/yaml", text);
const startTeamFile = (request) => postTeamFile("/api/team-file/confirm", "application/json", JSON.stringify(request));

/** "Show <id>" of a started job: the Work view with that team lead, once the host lists it. */
async function showTeamLead(id) {
	showWork();
	await refresh();
	if (knownTeamLead(id)) select(id);
}

/** One GET of the conversation tab. Resolves the parsed JSON, or null when the host did not answer. */
async function load(path) {
	try {
		const res = await api(path);
		return res.ok ? await res.json() : null;
	} catch {
		return null;
	}
}

/** The target of a #conv=<id>&entry=<n> fragment, or null when the fragment names no conversation. With no `src=own` it names an orchestrator entry. */
function convTarget() {
	const fragment = new URLSearchParams(location.hash.slice(1));
	const conv = fragment.get("conv");
	const entry = Number(fragment.get("entry"));
	return conv === null ? null : { conv, src: fragment.get("src") === "own" ? "own" : "orchestrator", ...(Number.isInteger(entry) && entry > 0 ? { entry } : {}) };
}

/** The target of a #board or #board&thread=<id> fragment, or null when the fragment does not name the board. */
function boardTarget() {
	const fragment = new URLSearchParams(location.hash.slice(1));
	if (!fragment.has("board")) return null;
	const thread = fragment.get("thread");
	return thread === null ? {} : { thread };
}

const teamLeadUrl = (id) => (id === undefined ? location.pathname : `#tl=${encodeURIComponent(id)}`);

/** Show the work, conversation, board, day report or settings view. The gate of a refused token stays over them. */
function showView(name) {
	if (!document.getElementById("page-gate").hidden) return false;
	for (const [tab, id] of Object.entries(VIEWS)) {
		if (tab !== name) document.getElementById(id).hidden = true;
		document.getElementById(`view-tab-${tab}`).setAttribute("aria-pressed", String(tab === name));
	}
	// The board fragment must not outlive its tab: a reload would open the board again.
	if (name !== "board" && boardTarget() !== null) history.replaceState(null, "", teamLeadUrl(selected));
	if (name === "work" && convTarget() !== null) history.replaceState(null, "", teamLeadUrl(selected));
	return true;
}

function showWork() {
	if (showView("work")) document.getElementById("page-main").hidden = false;
}

function showSettings() {
	if (showView("settings")) document.getElementById("settings-view").hidden = false;
}

function showDayReport() {
	if (!showView("dayreport")) return;
	document.getElementById("day-view").hidden = false;
	// The day report has no fragment of its own, so that the link of every report line changes the fragment.
	history.replaceState(null, "", location.pathname);
	dayReport.show();
}

/** A read that keeps its status, so that a 404 differs from a failed read. Null when the host did not answer. */
async function loadWithStatus(path) {
	try {
		const res = await api(path);
		return { status: res.status, body: res.ok ? await res.json() : null };
	} catch {
		return null;
	}
}

async function showConversations(target) {
	if (showView("conversations")) await conversations.show(target);
}

async function showBoard(target) {
	if (showView("board")) await board.show(target);
}

/** Leaving a view moves the last-visit marker of its team lead (P1, P2). */
function leaveView() {
	if (selected !== undefined) localStorage.setItem(VISIT_KEY + selected, String(Date.now()));
}

function select(id) {
	if (id === selected) return;
	leaveView();
	selected = id;
	const visited = id === undefined ? null : localStorage.getItem(VISIT_KEY + id);
	view = { openedAt: Date.now(), visitedAt: visited === null ? null : Number(visited) };
	if (boardTarget() === null) history.replaceState(null, "", teamLeadUrl(id));
	chat.select(id);
	render();
}

/** "Open the session of <id>". It adds a step to the history, so Back returns to Work. */
function openSessionButton(id) {
	const button = element("button", "open-session", `Open the session of ${id}`);
	button.type = "button";
	button.addEventListener("click", () => {
		history.pushState?.(null, "", `#conv=${encodeURIComponent(id)}&src=own`);
		showConversations({ conv: id, src: "own" });
	});
	return button;
}

function renderLink() {
	const status = linkStatus({ ...link, now: Date.now() });
	const pill = document.getElementById("host-pill");
	pill.className = `pill${status === "on" ? " on" : status === "down" ? " down" : ""}`;
	pill.textContent = status === "down" ? `● host down${link.lastAnswerAt === null ? "" : ` · last seen ${clock(link.lastAnswerAt)}`}` : status === "on" ? "● host on" : "● connecting";
	const banner = document.getElementById("host-banner");
	const back = status === "on" && Date.now() < link.backUntil;
	banner.hidden = status !== "down" && !back;
	banner.className = back ? "back" : "";
	const wait = Math.max(0, Math.ceil((link.nextTryAt - Date.now()) / 1000));
	const lastSeen = link.lastAnswerAt === null ? "" : ` This page shows the state of ${clock(link.lastAnswerAt)}. The items below may be out of date.`;
	document.getElementById("banner-text").textContent = back ? "Back online" : `The host does not answer.${lastSeen} Reconnecting. Next try in ${wait} s`;
	chat.updateSend();
	digest.update();
	settings.updateSave();
	costField.updateSave();
	teamFile.update();
}

function orchestratorRow(orch) {
	const row = element("div", "lead row");
	row.setAttribute("role", "listitem");
	row.append(element("span", "t", orch.name));
	if (orch.goal) row.append(element("span", "line", orch.goal));
	return row;
}

function render() {
	const orchestrators = state.orchestrators ?? [];
	document.getElementById("orchestrator-list").replaceChildren(...orchestrators.map(orchestratorRow));
	const leads = orderTeamLeads(state.teamLeads);
	const need = state.attention.length;
	document.getElementById("lead-count").textContent = `${leads.length} team leads`;
	document.getElementById("need-count").hidden = need === 0;
	document.getElementById("need-count").textContent = `${need} need you`;
	const list = document.getElementById("lead-list");
	list.replaceChildren(...(leads.length === 0 ? [element("p", "meta", "No team leads yet. Give the orchestrator a goal.")] : leads.flatMap((lead) => (lead.id === selected ? [leadRow(lead, true, select), openSessionButton(lead.id)] : [leadRow(lead, false, select)]))));
	const lead = leads.find((candidate) => candidate.id === selected);
	digest.render({ lead, items: state.attention, startCards: state.startCards ?? [], visitedAt: view.visitedAt, openedAt: view.openedAt });
	document.getElementById("chat-title").textContent = lead === undefined ? "Conversation" : `Conversation — ${lead.id}`;
	document.getElementById("activity-lead").textContent = lead?.id ?? "";
	const stoppedAtCostTarget = state.stoppedAtCostTarget === true || state.attention.some((item) => item.kind === "cost-target" && item.childId === undefined);
	costField.render({ spend: state.spend ?? 0, budget: state.budget ?? null, uncounted: state.uncounted ?? [], unknownPriceModels: state.unknownPriceModels ?? [], stoppedAtCostTarget });
	chat.render(state);
	split.refresh();
	renderLink();
}

/** One read of the state. The selection follows the URL fragment, then P5. */
async function refresh() {
	try {
		const res = await api("/api/state");
		if (!res.ok) return false;
		state = await res.json();
	} catch {
		return false;
	}
	closedItems.refresh();
	if (state.answerSwitch !== undefined) answerSwitch.render(state.answerSwitch);
	if (state.settings !== undefined) settings.render(state.settings);
	const wanted = hashTeamLead();
	const target = selected !== undefined && knownTeamLead(selected) ? selected : knownTeamLead(wanted) ? wanted : firstTeamLead(state.teamLeads)?.id;
	if (target === selected) render();
	else select(target);
	return true;
}

const hashTeamLead = () => new URLSearchParams(location.hash.slice(1)).get("tl");
const knownTeamLead = (id) => state.teamLeads.some((lead) => lead.id === id);

async function poll() {
	const answered = await refresh();
	if (link.refused) return;
	const now = Date.now();
	if (!document.getElementById("conv-view").hidden) conversations.refresh();
	board.refresh();
	if (answered) {
		if (link.wasDown) link.backUntil = now + ACK_MS;
		Object.assign(link, { lastAnswerAt: now, tries: 0, wasDown: false });
	} else if (linkStatus({ ...link, now }) === "down") link.wasDown = true;
	const wait = link.wasDown ? retryWait(link.tries++) : POLL_MS;
	link.nextTryAt = now + wait;
	renderLink();
	setTimeout(poll, wait);
}

const split = mountCentreSplit((mode) =>
	mode === "max-digest"
		? { text: `▾ ${document.getElementById("chat-title").textContent} · ${chat.unseen() === 0 ? "no new messages" : `${chat.unseen()} new`} · click or drag to bring back`, fresh: chat.unseen() > 0 }
		: { text: `▴ Since you last looked · ${state.attention.length === 0 ? "nothing needs you" : `${state.attention.length} need you`} · click or drag to bring back`, fresh: state.attention.length > 0 },
);
const chat = mountChatPane({ post, canSend, onSent: refresh });
const answerSwitch = mountAnswerSwitch({ setAnswers });
const digest = mountDigestPane({ post, press, confirmStart, canSend, onSent: refresh });
const teamFile = mountTeamFileDialog({ send: sendTeamFile, start: startTeamFile, show: showTeamLead, canSend });
const conversations = mountConversationPane({ load, checkOf: (id) => state.teamLeads.find((lead) => lead.id === id)?.check });
const board = mountBoardPane({ load });
const settings = mountSettingsPane({ save: saveSettings, canSend });
const costField = mountCostField({ save: saveCostTarget, canSend });
const closedItems = mountClosedItems({ load });
const dayReport = mountDayReportView({ load: loadWithStatus });

document.getElementById("token-form").addEventListener("submit", (event) => {
	event.preventDefault();
	sessionStorage.setItem(TOKEN_KEY, document.getElementById("token-input").value.trim());
	location.reload();
});
addEventListener("pagehide", leaveView);
document.getElementById("view-tab-work").addEventListener("click", showWork);
document.getElementById("view-tab-conversations").addEventListener("click", () => showConversations());
document.getElementById("view-tab-board").addEventListener("click", () => showBoard());
document.getElementById("view-tab-dayreport").addEventListener("click", showDayReport);
document.getElementById("view-tab-settings").addEventListener("click", showSettings);
addEventListener("hashchange", () => {
	const target = convTarget();
	if (target !== null) return showConversations(target);
	const onBoard = boardTarget();
	if (onBoard !== null) return showBoard(onBoard);
	if (location.hash === "#work") return showWork();
	const wanted = hashTeamLead();
	if (!knownTeamLead(wanted)) return;
	showWork();
	select(wanted);
});
let hiddenTimer;
document.addEventListener("visibilitychange", () => {
	clearTimeout(hiddenTimer);
	if (document.hidden) hiddenTimer = setTimeout(leaveView, LEAVE_MS);
});

if (takeToken() === null) showGate("Open the page link that the host printed, or type the page token.", true);
else {
	// The fragment is read here, before the first state read: `select` rewrites the fragment to #tl=....
	const opened = convTarget();
	if (opened !== null) showConversations(opened);
	const onBoard = boardTarget();
	if (onBoard !== null) showBoard(onBoard);
	poll();
	setInterval(renderLink, LINK_CHECK_MS);
}
