import { describe, expect, it } from "vitest";
import { B, NAME_OF_B, openWaiting, setReplyRule, steer, type Waiting } from "../steer_delivery/by_name_scene.ts";
import { webPageState } from "./web_page_state.ts";

// openrig-borrowings slice 2: the orchestrator names a lead, and the page filters the chat of a lead by its id (`about`).

const TIMEOUT = 90_000;

const stateOfPage = (h: Waiting) => webPageState(h.oversight, h.store);

describe("a steer by name on the page", () => {
	it("is in the chat of the lead: its message carries the id of the lead", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		expect(await steer(h, NAME_OF_B, "Take the session store.")).toContain("Steer outcome: sent");
		const sent = (await stateOfPage(h)).messages.filter((message) => message.kind === "orchestrator-to-team-lead");
		expect(sent.map(({ text, about }) => ({ text, about }))).toEqual([{ text: "Take the session store.", about: B }]);
	});

	it("that is held opens an item with the id of the lead, and one to an unknown name keeps the name as typed", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		setReplyRule(h.store, "ASK");
		expect(await steer(h, NAME_OF_B, "Drop the old table.")).toContain("Steer outcome: blocked");
		expect(await steer(h, "reader-fixer", "Are you there?")).toContain("Steer outcome: blocked");
		const { attention } = await stateOfPage(h);
		expect(attention.toSorted((a, b) => a.number - b.number).map((item) => item.childId)).toEqual([B, "reader-fixer"]);
	});
});
