import { describe, expect, it, onTestFinished } from "vitest";
import { readConversations } from "../conversation_view/conversation_entries.ts";
import { loadRecordingOf } from "../test_support/replay_modules.ts";
import { runView } from "../test_support/scenario_modules.ts";
import { CHILD, lastResponseOf, type Released, stopScene } from "../test_support/stop_first_scene.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

const TIMEOUT = 60_000;

const LATE: [string, Released, string][] = [
	["a reading", { mark: "the digest that came late" }, "the digest that came late"],
	["a failure", { error: "the disk is gone" }, "the disk is gone"],
];

describe("the recording of a run with one stop", { timeout: TIMEOUT }, () => {
	it.each(LATE)("holds one stop, with %s that ended after the turn on the stop", async (_name, released, part) => {
		const recordingOf = await loadRecordingOf();
		const scene = stopScene();
		const run = await scene.open();
		onTestFinished(run.close);
		run.stop("m1", "hang");
		await run.arrived(1);
		await run.idle();
		scene.release(released);
		await waitUntil(run.inputs, (texts) => texts.some((text) => text.includes(part)), 5000);
		const { summaries, entries } = await readConversations(run.host, scene.storeFile);
		const view = runView({ conversations: summaries.map((summary) => ({ ...summary, entries: entries.get(summary.id) ?? [] })) });
		const { stops } = recordingOf({ name: "late", goal: "Fix the reader queue" }, view);
		expect(stops.map((stop) => stop.childId)).toEqual([CHILD]);
		expect(stops[0]?.text).toContain(lastResponseOf("m1"));
		expect(stops[0]?.text).toContain(part);
	});
});
