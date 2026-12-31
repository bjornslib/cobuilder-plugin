import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { exportOf } from "../../test_support/host_modules.ts";
import { idsOf } from "../../test_support/web_channel_modules.ts";

// Slice 18, The repo list on the Settings tab. `mountSettingsPane` draws `repos` into the list #setting-repos, one row for each repo with a
// Remove button, and shows #setting-repos-empty with no row. #setting-repo-add and #setting-repo-add-button add one, #setting-repo-error says
// why not, and #setting-repos-source names the config file. A save holds `repos` only when the engineer changed the list.

const HTML = readFileSync(join(import.meta.dirname, "index.html"), "utf8");
const REPO_IDS = ["setting-repos", "setting-repos-empty", "setting-repos-source", "setting-repo-add", "setting-repo-add-button", "setting-repo-error"];
const FIELDS = ["orchestrator", "teamLead", "subAgent"];
const IDS = [...REPO_IDS, "settings-view", "view-tab-settings", "settings-form", "settings-cause", "settings-note", "settings-changes", "settings-save", "setting-teamLeadFallbacks", "setting-teamLeadFallbacks-error", ...FIELDS.flatMap((field) => [`setting-${field}`, `setting-${field}-source`, `setting-${field}-error`])];

const settingsOf = (repos: string[], hash = "h1") => ({
	hash,
	models: Object.fromEntries(FIELDS.map((field) => [field, { model: "a/b", source: "default" }])),
	repos,
	changes: [],
});

type Answer = { status: number; body: { error?: string; settings?: object } };
type Mount = (o: { save(body: unknown): Promise<Answer>; canSend(): boolean }) => { render(settings: object): void };

let doc: FakeDocument;
const holder = globalThis as { document?: unknown };
const el = (id: string) => doc.getElementById(id) as FakeElement;

beforeEach(() => {
	doc = new FakeDocument(IDS);
	holder.document = doc;
});

afterEach(() => {
	delete holder.document;
});

async function mounted({ up = true, answer = { status: 200, body: {} } as Answer } = {}) {
	const mount = await exportOf<Mount>("../engineer_channels/web_page/settings_pane.js", "mountSettingsPane");
	const saves: unknown[] = [];
	const pane = mount({
		save: async (body) => {
			saves.push(body);
			return answer;
		},
		canSend: () => up,
	});
	const rows = () => el("setting-repos").children;
	const listed = () => rows().map((row) => row.textContent.replace("Remove", "").trim());
	const add = (name: string) => {
		el("setting-repo-add").value = name;
		el("setting-repo-add").dispatchEvent({ type: "input" });
		el("setting-repo-add-button").click();
	};
	const remove = (name: string) => {
		expect(listed()).toContain(name);
		rows()[listed().indexOf(name)]!.children.find((child) => child.tagName === "BUTTON")!.click();
	};
	const submit = async () => {
		el("settings-form").dispatchEvent({ type: "submit" });
		const { promise, resolve } = Promise.withResolvers<void>();
		setImmediate(resolve);
		await promise;
	};
	return { pane, saves, listed, add, remove, submit };
}

describe("the repo list of the Settings tab", () => {
	it("shows a row for each repo of the file and names the file as the source", async () => {
		const { pane, listed } = await mounted();
		pane.render(settingsOf(["acme/site", "acme/tools"]));
		expect(listed()).toEqual(["acme/site", "acme/tools"]);
		expect(el("setting-repos-empty").hidden).toBe(true);
		expect(el("setting-repos-source").textContent).toContain("config file");
	});

	it("says for an empty list that it limits nothing", async () => {
		const { pane, listed } = await mounted();
		pane.render(settingsOf([]));
		expect(listed()).toEqual([]);
		expect(el("setting-repos-empty").hidden).toBe(false);
		expect(el("setting-repos-empty").textContent + HTML).toContain("limits nothing");
	});

	it("saves the list with an added and a removed repo, and notes that it is not saved yet", async () => {
		const { pane, add, remove, submit, saves, listed } = await mounted();
		pane.render(settingsOf(["acme/site", "acme/old"]));
		add(" acme/new ");
		expect(el("settings-note").textContent).toBe("Not saved yet");
		remove("acme/old");
		expect(listed()).toEqual(["acme/site", "acme/new"]);
		expect(el("setting-repo-add").value).toBe("");
		await submit();
		expect(saves).toEqual([{ hash: "h1", models: {}, repos: ["acme/site", "acme/new"] }]);
	});

	it("saves an empty list after the last repo is removed", async () => {
		const { pane, remove, submit, saves } = await mounted();
		pane.render(settingsOf(["acme/site"]));
		remove("acme/site");
		await submit();
		expect(saves).toEqual([{ hash: "h1", models: {}, repos: [] }]);
	});

	it.each(["site", "https://github.com/acme/site", "a/b/c", "acme/ site", ""])("adds no %j, and says how to write a repo", async (name) => {
		const { pane, add, listed } = await mounted();
		pane.render(settingsOf(["acme/tools"]));
		add(name);
		expect(listed()).toEqual(["acme/tools"]);
		expect(el("setting-repo-error").textContent).toContain("owner/name");
		add("acme/site");
		expect(el("setting-repo-error").textContent).toBe("");
	});

	it("adds one repo once: letter case does not count", async () => {
		const { pane, add, listed } = await mounted();
		pane.render(settingsOf(["Acme/Site"]));
		add("acme/SITE");
		expect(listed()).toEqual(["Acme/Site"]);
	});

	it("keeps an edited list over the next read of the state, and follows the state again after the save", async () => {
		const { pane, add, submit, listed } = await mounted({ answer: { status: 200, body: { settings: settingsOf(["acme/site", "acme/new"], "h3") } } });
		pane.render(settingsOf(["acme/site"]));
		add("acme/new");
		pane.render(settingsOf(["acme/other"], "h2"));
		expect(listed()).toEqual(["acme/site", "acme/new"]);
		await submit();
		pane.render(settingsOf(["acme/last"], "h4"));
		expect(listed()).toEqual(["acme/last"]);
	});

	it("can still be edited with the host down, and saves nothing", async () => {
		const { pane, add, submit, saves, listed } = await mounted({ up: false });
		pane.render(settingsOf([]));
		add("acme/site");
		expect(listed()).toEqual(["acme/site"]);
		await submit();
		expect(saves).toEqual([]);
	});

	it("is on the page", () => {
		const ids = idsOf(HTML);
		expect(REPO_IDS.filter((id) => !ids.has(id))).toEqual([]);
		expect(HTML).toMatch(/<button\b[^>]*type="button"[^>]*id="setting-repo-add-button"|<button\b[^>]*id="setting-repo-add-button"[^>]*type="button"/);
	});
});
