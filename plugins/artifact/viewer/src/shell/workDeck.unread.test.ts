/**
 * A design with no stage has no lane. `unreadDesigns` lists it for the one card, and the
 * lane rules never read a null stage as text.
 *
 * The module is read as a namespace, so a missing `unreadDesigns` fails an assertion and
 * not the typecheck of the test file.
 */

import { describe, expect, it } from "vitest";

import type { DesignRow } from "@/data/types";

import { DECK, idsOf } from "./testSupport/workDeck/fixtures";
import { NO_STAGE, unreadRow } from "./testSupport/unread/fixtures";
import * as workDeck from "./workDeck";

const { LANES, laneOf, laneRows, walkedRows } = workDeck;
const MIXED = [DECK[0], unreadRow("unread-alpha"), DECK[2], unreadRow("unread-beta"), DECK[5]];

function unreadDesigns(rows: readonly DesignRow[]): DesignRow[] {
  const read = (workDeck as unknown as Record<string, unknown>).unreadDesigns;
  expect(typeof read, "workDeck.ts exports unreadDesigns").toBe("function");
  return (read as (rows: readonly DesignRow[]) => DesignRow[])(rows);
}

function listsTheUnreadRowsInOrder() {
  expect(idsOf(unreadDesigns(MIXED))).toEqual(["unread-alpha", "unread-beta"]);
}

function listsNoStagedRow() {
  expect(unreadDesigns(DECK)).toEqual([]);
  expect(unreadDesigns([])).toEqual([]);
}

function leavesUnreadRowsOutOfEveryLane() {
  const inLanes = idsOf(walkedRows(LANES, MIXED, ""));
  expect(inLanes).toEqual(["gate-doc-surfacing", "gate-state-resolution", "plugin-split"]);
  expect(LANES.flatMap((lane) => idsOf(laneRows(lane, MIXED, "")))).not.toContain("unread-alpha");
}

function splitsTheRowsBetweenLanesAndCard() {
  const inLanes = walkedRows(LANES, MIXED, "").length;
  expect(inLanes + unreadDesigns(MIXED).length).toBe(MIXED.length);
}

describe("laneOf", () => {
  it("gives no lane to a null stage", () => expect(laneOf(NO_STAGE)).toBeNull());
  it("still gives a lane to a stage the lanes name", () => expect(laneOf("approved")?.key).toBe("build"));
});

describe("unreadDesigns", () => {
  it("lists the rows with a null stage, in the order of the rows", listsTheUnreadRowsInOrder);
  it("lists none of the rows that hold a stage", listsNoStagedRow);
  it("leaves each unread row out of every lane", leavesUnreadRowsOutOfEveryLane);
  it("splits the rows between the lanes and the card, so none drops out", splitsTheRowsBetweenLanesAndCard);
});
