import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as fakeProcesses from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { closedRecords } from "../test_support/closed_item_modules.ts";
import { codeOf, ENGINEER, heldStartScene, processes, settle } from "../test_support/held_start_scene.ts";
import { expectSoon } from "../test_support/telegram_delivery_modules.ts";

// Slice 21: each close of a grant item keeps one record with one reason.

const SCENE = { timeout: 40_000 };
const TASK = "Fix the failing test. secret:API_TOKEN";

describe("the record of a grant item", SCENE, () => {
	const scene = heldStartScene(fakeProcesses);

	async function held(o: Awaited<ReturnType<typeof scene.open>>) {
		await o.say("fix it.", { task: TASK });
		return o.grant();
	}

	const reasons = async (o: Awaited<ReturnType<typeof scene.open>>) => (await closedRecords(o.storeFile)).map((record) => [record.reason, record.by]);

	it.each([
		["allow", "allowed"],
		["deny", "denied"],
	] as const)("%s keeps the item as %s by the engineer, and a second press changes nothing", async (decision, reason) => {
		const o = await scene.open();
		const item = await held(o);
		const before = Date.now();
		await o.press(item.actionHash, decision);
		const first = await closedRecords(o.storeFile);
		expect(first).toEqual([expect.objectContaining({ reason, by: "engineer" })]);
		expect(first[0]!.item).toMatchObject({ kind: "grant", number: item.number, text: TASK });
		expect(first[0]!.closedAt).toBeGreaterThanOrEqual(before);
		expect(first[0]!.closedAt).toBeLessThanOrEqual(Date.now());
		expect(await o.press(item.actionHash, decision === "allow" ? "deny" : "allow")).toBe("unknown");
		await o.reopen();
		await settle();
		expect(await closedRecords(o.storeFile)).toEqual(first);
	});

	it("says allowed for /allow on Telegram, and a forwarded or wrong one records nothing", async () => {
		const o = await scene.open({ telegram: {} });
		await o.sayOnTelegram("fix it.", ENGINEER, { task: TASK });
		const item = await o.grant();
		await o.telegramMessage(`/allow ${codeOf(item)}`, { forward_origin: { type: "user" } });
		await o.telegramMessage("/allow 99-deadbeef");
		await settle();
		expect(await closedRecords(o.storeFile)).toEqual([]);
		await o.telegramMessage(`/allow ${codeOf(item)}`);
		await expectSoon(() => o.grants(), (items) => items.length === 0, "the item closed");
		expect(await reasons(o)).toEqual([["allowed", "engineer"]]);
		expect(processes()).toBe(1);
	});

	it("records nothing while the start fails, and one allowed record when it starts", async () => {
		const o = await scene.open();
		const item = await held(o);
		o.route.reason = "fake: the studio is full";
		expect(await o.press(item.actionHash, "allow")).toBe("error");
		expect(await closedRecords(o.storeFile)).toEqual([]);
		o.route.reason = undefined;
		await o.press(item.actionHash, "allow");
		expect(await reasons(o)).toEqual([["allowed", "engineer"]]);
	});

	it("records the item of a start that a host restart cut off, once, by the host", async () => {
		const o = await scene.open();
		const item = await held(o);
		o.route.hang = true;
		void o.pressInHost(item.actionHash).catch(() => {});
		await expectSoon(async () => o.route.calls, (calls) => calls === 1, "the press reached the start");
		await o.reopen();
		await expectSoon(() => o.grants(), (items) => items.length === 0, "the restart closes the item");
		await o.reopen();
		const records = await closedRecords(o.storeFile);
		expect(records.map((record) => [record.item.number, record.by])).toEqual([[item.number, "host"]]);
		expect(["withdrawn", "overtaken"]).toContain(records[0]!.reason);
	});
});
