import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { exportOf } from "../../test_support/host_modules.ts";
import { idsOf } from "../../test_support/web_channel_modules.ts";

// Slice 17, One config file sets the models, and the page edits it: the Settings tab. `settings_pane.js` exports
// `mountSettingsPane({ save, canSend })`. It draws into #setting-<field>, #setting-<field>-source, #setting-<field>-error, #settings-cause,
// #settings-note, #settings-changes, and #settings-save, and takes the submit of #settings-form. `render(settings)` draws the `settings` of
// GET /api/state. `save(body)` posts to /api/settings and gives `{ status, body }`, or null when the host did not answer.

const PAGE_DIR = import.meta.dirname;
const HTML = readFileSync(join(PAGE_DIR, "index.html"), "utf8");
const FIELDS = ["orchestrator", "teamLead", "subAgent"] as const;
type Field = (typeof FIELDS)[number];
const IDS = ["setting-repos", "setting-repos-empty", "setting-repos-source", "setting-repo-add", "setting-repo-add-button", "setting-repo-error", "settings-view", "view-tab-settings", "settings-form", "settings-cause", "settings-note", "settings-changes", "settings-save", "setting-teamLeadFallbacks", "setting-teamLeadFallbacks-error", ...FIELDS.flatMap((field) => [`setting-${field}`, `setting-${field}-source`, `setting-${field}-error`])];

const TIME = Date.UTC(2026, 11, 26, 10, 0);
const settingsOf = (teamLead: string, hash: string, extra: object = {}) => ({
	hash,
	models: {
		orchestrator: { model: "openrouter/f/orch", source: "env file" },
		teamLead: { value: teamLead, model: teamLead, source: "config" },
		subAgent: { model: teamLead, source: "config" },
	},
	repos: [] as string[],
	changes: [] as object[],
	...extra,
});

type Answer = { status: number; body: { error?: string; field?: string; settings?: object } } | null;
type Pane = { render(settings: object): void };
type Mount = (o: { save(body: unknown): Promise<Answer>; canSend(): boolean }) => Pane;

let doc: FakeDocument;
const holder = globalThis as { document?: unknown };
const el = (id: string) => doc.getElementById(id) as FakeElement;
const input = (field: Field) => el(`setting-${field}`);

beforeEach(() => {
	doc = new FakeDocument(IDS);
	holder.document = doc;
});

afterEach(() => {
	delete holder.document;
});

async function flush(): Promise<void> {
	for (let turn = 0; turn < 10; turn++) await Promise.resolve();
	const { promise, resolve } = Promise.withResolvers<void>();
	setImmediate(resolve);
	await promise;
}

async function mounted(answer: Answer = { status: 200, body: {} }, up = true) {
	const mount = await exportOf<Mount>("../engineer_channels/web_page/settings_pane.js", "mountSettingsPane");
	const saves: unknown[] = [];
	const pane = mount({
		save: async (body) => {
			saves.push(body);
			return answer;
		},
		canSend: () => up,
	});
	const type = (field: Field, value: string) => {
		input(field).value = value;
		input(field).dispatchEvent({ type: "input" });
	};
	const submit = async () => {
		el("settings-form").dispatchEvent({ type: "submit" });
		await flush();
	};
	return { pane, saves, type, submit };
}

describe("the Settings tab draws the settings", () => {
	it("shows the value of the file, leaves a field with no value blank, and names each source", async () => {
		const { pane } = await mounted();
		pane.render(settingsOf("openrouter/c/lead", "h1"));
		expect(FIELDS.map((field) => input(field).value)).toEqual(["", "openrouter/c/lead", ""]);
		expect(el("setting-teamLead-source").textContent).toContain("config");
		for (const word of ["env file", "openrouter/f/orch"]) expect(el("setting-orchestrator-source").textContent).toContain(word);
		expect(el("settings-save").disabled).toBe(false);
	});

	it("names the model that the host runs, and the one that counts from the next host start", async () => {
		const { pane } = await mounted();
		const orchestrator = { value: "openrouter/new/orch", model: "openrouter/old/orch", source: "config", next: "openrouter/new/orch" };
		const settings = settingsOf("openrouter/a/b", "h1");
		pane.render({ ...settings, models: { ...settings.models, orchestrator } });
		const line = el("setting-orchestrator-source").textContent;
		expect(line).toContain("In use: openrouter/old/orch");
		expect(line).toMatch(/openrouter\/new\/orch.*next host start/);
		expect(el("setting-teamLead-source").textContent).not.toContain("next host start");
	});

	it("shows a change of each save", async () => {
		const { pane } = await mounted();
		pane.render(settingsOf("openrouter/a/b", "h1"));
		const empty = el("settings-changes").children.length;
		pane.render(settingsOf("openrouter/a/b", "h2", { changes: [{ time: TIME, author: "engineer", changed: ["teamLead"] }, { time: TIME - 1, author: "engineer", changed: ["subAgent"] }] }));
		expect(el("settings-changes").children.length).toBe(empty + 2);
	});

	it("shows the cause of a bad file, and Save is inert", async () => {
		const { pane, saves, submit } = await mounted();
		pane.render(settingsOf("openrouter/a/b", "h1", { error: "priority.yaml: Unknown field extra_field" }));
		expect(el("settings-cause").textContent).toContain("extra_field");
		expect(el("settings-cause").hidden).toBe(false);
		expect(el("settings-save").disabled).toBe(true);
		await submit();
		expect(saves).toEqual([]);
	});

	it("is inert with the host down", async () => {
		const { pane, saves, submit } = await mounted(undefined, false);
		pane.render(settingsOf("openrouter/a/b", "h1"));
		expect(el("settings-save").disabled).toBe(true);
		await submit();
		expect(saves).toEqual([]);
	});

	it("keeps a typed value over the next read of the state, and fills the other fields", async () => {
		const { pane, type } = await mounted();
		pane.render(settingsOf("openrouter/a/b", "h1"));
		type("orchestrator", "ollama/typed");
		pane.render(settingsOf("openrouter/a/c", "h2"));
		expect([input("orchestrator").value, input("teamLead").value]).toEqual(["ollama/typed", "openrouter/a/c"]);
		expect(el("settings-note").textContent).not.toBe("");
	});
});

describe("a save of the Settings tab", () => {
	it("sends each filled field with the hash that the page read", async () => {
		const { pane, type, submit, saves } = await mounted();
		pane.render(settingsOf("openrouter/a/b", "h1"));
		type("subAgent", " openrouter/s/a ");
		await submit();
		expect(saves).toEqual([{ hash: "h1", models: { teamLead: "openrouter/a/b", subAgent: "openrouter/s/a" } }]);
	});

	it("leaves out a field that the engineer emptied", async () => {
		const { pane, type, submit, saves } = await mounted();
		pane.render(settingsOf("openrouter/a/b", "h1"));
		type("teamLead", "");
		await submit();
		expect(saves).toEqual([{ hash: "h1", models: {} }]);
	});

	it("shows the cause at the refused field, keeps the typed value, and clears the cause at the next edit", async () => {
		const { pane, type, submit } = await mounted({ status: 400, body: { field: "subAgent", error: "No model list holds openai/x" } });
		pane.render(settingsOf("openrouter/a/b", "h1"));
		type("subAgent", "openai/x");
		await submit();
		expect(el("setting-subAgent-error").textContent).toContain("openai/x");
		expect(el("setting-teamLead-error").textContent).toBe("");
		expect(el("settings-note").textContent).toContain("openai/x");
		expect(input("subAgent").value).toBe("openai/x");
		type("subAgent", "openai/y");
		expect(el("setting-subAgent-error").textContent).toBe("");
	});

	it("shows the new values of a changed file in the fields that the engineer did not touch, and saves with the new hash", async () => {
		const { pane, type, submit, saves } = await mounted({ status: 409, body: { error: "The config file changed.", settings: settingsOf("openrouter/new/lead", "h2") } });
		pane.render(settingsOf("openrouter/a/b", "h1"));
		type("orchestrator", "ollama/typed");
		await submit();
		expect([input("orchestrator").value, input("teamLead").value]).toEqual(["ollama/typed", "openrouter/new/lead"]);
		expect(el("settings-note").textContent).toContain("The config file changed.");
		await submit();
		expect(saves[1]).toEqual({ hash: "h2", models: { orchestrator: "ollama/typed", teamLead: "openrouter/new/lead" } });
	});

	it("says that nothing was saved when the host does not answer", async () => {
		const { pane, type, submit } = await mounted(null);
		pane.render(settingsOf("openrouter/a/b", "h1"));
		type("teamLead", "openrouter/a/c");
		const before = el("settings-note").textContent;
		await submit();
		expect(el("settings-note").textContent).not.toBe(before);
		expect(input("teamLead").value).toBe("openrouter/a/c");
		expect(el("settings-save").disabled).toBe(false);
	});
});

describe("the page holds the Settings tab", () => {
	it("has each element of the pane, the tab in the header, and a hidden view", () => {
		const ids = idsOf(HTML);
		expect(IDS.filter((id) => !ids.has(id))).toEqual([]);
		const header = /<header\b[^>]*>([\s\S]*?)<\/header>/.exec(HTML)?.[1] ?? "";
		expect(header).toContain('id="view-tab-settings"');
		expect(HTML).toMatch(/<section\b[^>]*\bid="settings-view"[^>]*\bhidden\b/);
	});

	it("opens on the tab, draws the settings of the state, and posts a save to /api/settings with the long wait", async () => {
		const holderOf = globalThis as Record<string, unknown>;
		const names = ["location", "history", "sessionStorage", "localStorage", "fetch", "addEventListener", "window"];
		const saved = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
		const stub = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
		vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
		const waits: number[] = [];
		const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
			waits.push(ms);
			return new AbortController().signal;
		});
		try {
			doc = new FakeDocument([...idsOf(HTML)]);
			holder.document = doc;
			el("centre").style.setProperty = () => {};
			el("settings-view").hidden = true;
			// index.html hides the gate, and the page shows no view over an open gate.
			el("page-gate").hidden = true;
			const posts: { path: string; body: unknown; wait: number | undefined }[] = [];
			stub("location", { hash: "", pathname: "/", reload() {} });
			stub("history", { replaceState() {} });
			stub("sessionStorage", { getItem: () => "token-1", setItem() {}, removeItem() {} });
			stub("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
			stub("addEventListener", () => {});
			stub("window", { addEventListener() {} });
			stub("fetch", async (path: string, init?: { method?: string; body?: string }) => {
				if (init?.method === "POST") posts.push({ path, body: JSON.parse(init.body ?? "null"), wait: waits.at(-1) });
				const state = { messages: [], teamLeads: [], attention: [], settings: settingsOf("openrouter/c/lead", "h1") };
				const ok = path === "/api/state" || init?.method === "POST";
				return { ok, status: ok ? 200 : 404, json: async () => (path === "/api/state" ? state : {}) };
			});
			vi.resetModules();
			await import("./page_view.js" as string);
			await flush();
			el("view-tab-settings").click();
			await flush();
			expect(el("settings-view").hidden).toBe(false);
			expect(el("page-main").hidden).toBe(true);
			expect(input("teamLead").value).toBe("openrouter/c/lead");
			el("settings-form").dispatchEvent({ type: "submit" });
			await flush();
			expect(posts).toEqual([{ path: "/api/settings", body: { hash: "h1", models: { teamLead: "openrouter/c/lead" } }, wait: 90_000 }]);
			el("view-tab-work").click();
			expect(el("settings-view").hidden).toBe(true);
		} finally {
			timeout.mockRestore();
			vi.useRealTimers();
			vi.resetModules();
			for (const [name, descriptor] of saved) {
				if (descriptor === undefined) delete holderOf[name];
				else Object.defineProperty(globalThis, name, descriptor);
			}
		}
	});
});

describe("the fallbacks of the Settings tab", () => {
	const field = () => doc.getElementById("setting-teamLeadFallbacks") as FakeElement;

	it("shows the saved names in order, and saves an edit as a list", async () => {
		const { pane, saves, submit } = await mounted();
		pane.render({ ...settingsOf("openrouter/a/b", "h1"), teamLeadFallbacks: ["openrouter/x/y", "ollama/z"] });
		expect(field().value).toBe("openrouter/x/y, ollama/z");
		field().value = " ollama/z ,openrouter/x/y,, ";
		field().dispatchEvent({ type: "input" });
		await submit();
		expect(saves[0]).toMatchObject({ hash: "h1", teamLeadFallbacks: ["ollama/z", "openrouter/x/y"] });
	});

	it("sends no list that was not edited, and shows why the host refused one", async () => {
		const { pane, saves, submit } = await mounted({ status: 400, body: { field: "teamLeadFallbacks", error: "No model list holds openai/x" } } as never);
		pane.render({ ...settingsOf("openrouter/a/b", "h1"), teamLeadFallbacks: ["ollama/z"] });
		await submit();
		expect(saves[0]).not.toHaveProperty("teamLeadFallbacks");
		expect(doc.getElementById("setting-teamLeadFallbacks-error")!.textContent).toBe("No model list holds openai/x");
	});

	it("renders a change row naming 'fallbacks for team leads' when teamLeadFallbacks changed", async () => {
		const { pane } = await mounted();
		pane.render(settingsOf("openrouter/a/b", "h1", { teamLeadFallbacks: ["ollama/z"], changes: [{ time: TIME, author: "engineer", changed: ["teamLeadFallbacks"] }] }));
		const rows = el("settings-changes").children;
		expect(rows).toHaveLength(1);
		expect(rows[0]!.textContent).toContain("Changed: fallbacks for team leads");
	});

	it("does not overwrite unsaved user edits in the Fallbacks field on a background poll refresh", async () => {
		const { pane } = await mounted();
		pane.render({ ...settingsOf("openrouter/a/b", "h1"), teamLeadFallbacks: ["openrouter/x/y"] });
		field().value = "ollama/z, nvidia/m";
		field().dispatchEvent({ type: "input" });
		expect(el("settings-note").textContent).toBe("Not saved yet");
		// Background poll refresh with unchanged hash keeps "Not saved yet" and user edits
		pane.render({ ...settingsOf("openrouter/a/b", "h1"), teamLeadFallbacks: ["openrouter/other/model"] });
		expect(field().value).toBe("ollama/z, nvidia/m");
		expect(el("settings-note").textContent).toBe("Not saved yet");
		// Refresh with a new hash also preserves unsaved Fallbacks edits while updating untouched fields
		pane.render({ ...settingsOf("openrouter/a/c", "h2"), teamLeadFallbacks: ["openrouter/another/model"] });
		expect(field().value).toBe("ollama/z, nvidia/m");
		expect(input("teamLead").value).toBe("openrouter/a/c");
	});
});
