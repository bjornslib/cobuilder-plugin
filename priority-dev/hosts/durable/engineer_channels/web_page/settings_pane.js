// The Settings tab: the model of each role in the config file of the host, where the model in use comes from, the repo list, and the saves (ADR-0060).
// It draws `settings` of GET /api/state. `save(body)` posts `{ hash, models, teamLeadFallbacks?, repos? }`, and resolves with `{ status, body }`, or null with no answer.
import { clock, element } from "./page_dom.js";
import { ACK_MS } from "./page_rules.js";
import { mountRepoList } from "./repo_list_editor.js";

const ROLES = { orchestrator: "orchestrator", teamLead: "team leads", subAgent: "sub agents" };
const FALLBACKS = "teamLeadFallbacks";
const SOURCES = { config: "the config file", flag: "a flag", variable: "a variable", "env file": "the .env file", default: "the default" };

const byId = (id) => document.getElementById(id);
const input = (field) => byId(`setting-${field}`);

function fieldError(field, text) {
	byId(`setting-${field}-error`).textContent = text;
	input(field).classList.toggle("bad", text !== "");
}

function changeRow(change) {
	const what = change.changed.map((name) => (name === FALLBACKS ? "fallbacks for team leads" : ROLES[name] === undefined ? name : `model for ${ROLES[name]}`)).join(", ");
	const day = new Date(change.time).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
	const row = element("div", "");
	row.append(element("span", "", `Changed: ${what}`), element("span", "meta", `${day} ${clock(change.time)}, by you`));
	return row;
}

/** The value of the file in each field with no unsaved edit, the model in use of each role, the cause of a bad file, and the saves. */
function draw(settings, edited) {
	for (const field of Object.keys(ROLES)) {
		const { value = "", model, source, next } = settings.models[field];
		if (!edited.has(field) && input(field).value !== value) input(field).value = value;
		// The value stays in the field, so a save keeps what the file holds for a host with the sandbox.
		const off = field === "subAgent" && settings.noSandbox === true;
		input(field).disabled = off;
		const later = next === undefined ? "" : `. ${next} counts from the next host start`;
		byId(`setting-${field}-source`).textContent = off ? "Needs a host with the sandbox." : `In use: ${model}, from ${SOURCES[source] ?? source}${later}`;
	}
	const listed = (settings.teamLeadFallbacks ?? []).join(", ");
	if (!edited.has(FALLBACKS) && input(FALLBACKS).value !== listed) input(FALLBACKS).value = listed;
	byId("settings-cause").textContent = settings.error ?? "";
	byId("settings-cause").hidden = settings.error === undefined;
	byId("settings-changes").replaceChildren(...settings.changes.map(changeRow));
}

/** The filled fields, as the body of a save holds them. It clears the cause at each field. */
function typedModels() {
	const models = {};
	for (const field of Object.keys(ROLES)) {
		const model = input(field).value.trim();
		if (model !== "") models[field] = model;
		fieldError(field, "");
	}
	return models;
}

/** The names of the fallback field, in order. */
const typedFallbacks = () => input(FALLBACKS).value.split(",").map((name) => name.trim()).filter(Boolean);

export function mountSettingsPane({ save, canSend }) {
	/** The fields with an edit that is not saved. The state does not write over them. */
	const edited = new Set();
	let settings;
	let busy = false;
	let ackTimer;

	const note = (text) => {
		clearTimeout(ackTimer);
		byId("settings-note").textContent = text;
	};
	const repos = mountRepoList(() => note("Not saved yet"));

	function updateSave() {
		const button = byId("settings-save");
		button.disabled = busy || settings === undefined || settings.error !== undefined || !canSend();
		button.textContent = busy ? "Saving…" : "Save settings";
	}

	function render(next) {
		const changed = settings !== undefined && settings.hash !== next.hash;
		settings = next;
		draw(next, edited);
		repos.render(next.repos, next.error !== undefined);
		if (changed && (edited.size > 0 || repos.edit() !== undefined)) note("The config file changed. Fields that you did not edit show its values.");
		updateSave();
	}

	function saved({ models: sent, repos: sentRepos, teamLeadFallbacks: sentFallbacks }, body) {
		// An edit that was made while the save ran stays.
		if (sentFallbacks !== undefined && typedFallbacks().join() === sentFallbacks.join()) edited.delete(FALLBACKS);
		for (const field of Object.keys(ROLES)) if (edited.has(field) && input(field).value.trim() === (sent[field] ?? "")) edited.delete(field);
		repos.saved(sentRepos);
		if (body.settings !== undefined) render(body.settings);
		note("Saved.");
		ackTimer = setTimeout(() => note(""), ACK_MS);
	}

	function refused(body) {
		if (body.settings !== undefined) render(body.settings);
		if (body.field !== undefined) fieldError(body.field, body.error);
		note(`Not saved. ${body.error ?? ""}`);
	}

	async function submit() {
		if (byId("settings-save").disabled) return;
		const list = repos.edit();
		const sent = { models: typedModels(), ...(edited.has(FALLBACKS) ? { [FALLBACKS]: typedFallbacks() } : {}), ...(list === undefined ? {} : { repos: list }) };
		fieldError(FALLBACKS, "");
		busy = true;
		note("");
		updateSave();
		const answer = await save({ hash: settings.hash, ...sent });
		busy = false;
		if (answer === null) note("Not saved. The host did not answer.");
		else if (answer.status === 200) saved(sent, answer.body);
		else refused(answer.body);
		updateSave();
	}

	for (const field of [...Object.keys(ROLES), FALLBACKS]) {
		input(field).addEventListener("input", () => {
			edited.add(field);
			fieldError(field, "");
			note("Not saved yet");
		});
	}
	byId("settings-form").addEventListener("submit", (event) => {
		event.preventDefault();
		submit();
	});

	return { render, updateSave };
}
