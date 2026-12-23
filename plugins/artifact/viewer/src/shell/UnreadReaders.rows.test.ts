/**
 * The board readers in readiness/rows.ts take the status word of a design from the
 * stage. A null stage must give the words "stage unread" in every reader, so the status
 * strip never offers a tab that reads "null" and a tab selects the unread design.
 */

import { describe, expect, it } from "vitest";

import { boardStatus, matchesStatus, statusTabs, type BoardSource } from "./readiness/rows";
import { unreadRow } from "./testSupport/unread/fixtures";

const WORD = "stage unread";
const BAD_WORD = /\b(null|undefined)\b/;

const source = (id: string): BoardSource => ({ kind: "design", row: unreadRow(id) });

function statusReadsTheWord() {
  expect(boardStatus(source("unread-alpha"))).toBe(WORD);
}

function twoDesignsShareOneTab() {
  expect(statusTabs([source("unread-alpha"), source("unread-beta")])).toEqual([WORD]);
}

function noTabReadsNull() {
  expect(statusTabs([source("unread-alpha")]).join(" ")).not.toMatch(BAD_WORD);
}

function theTabSelectsTheDesign() {
  expect(matchesStatus(source("unread-alpha"), WORD)).toBe(true);
}

describe("the board status readers with a null stage", () => {
  it("gives the words stage unread from boardStatus", statusReadsTheWord);
  it("offers one tab that reads stage unread for two unread designs", twoDesignsShareOneTab);
  it("offers no tab that reads null or undefined", noTabReadsNull);
  it("selects an unread design with the tab stage unread", theTabSelectsTheDesign);
});
