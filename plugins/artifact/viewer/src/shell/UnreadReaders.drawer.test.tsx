/**
 * The detail pane and the deck row read `design.stage` as text. With a null stage each
 * must print the words "stage unread", and never "null" or "undefined".
 */

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";

import { DeckRow } from "./drawer/deckRow";
import { DetailPane } from "./drawer/detailPane";
import { installJsdomStubs } from "./testSupport/jsdom";
import { unreadRow } from "./testSupport/unread/fixtures";

const WORD = "stage unread";
const BAD_WORD = /\b(null|undefined)\b/;
const EPIC_STATE = () => ({ state: "open", refined: false });

beforeAll(installJsdomStubs);

afterEach(cleanup);

function renderDetailPane() {
  const row = unreadRow("unread-alpha");
  const pane = <DetailPane row={row} records={null} epicState={EPIC_STATE} onLeave={() => {}} onClose={() => {}} />;
  render(<TooltipProvider delayDuration={150}>{pane}</TooltipProvider>);
  return screen.getByRole("complementary", { name: "unread-alpha in detail" });
}

function renderDeckRow(name: string | RegExp = /unread-alpha/) {
  const row = <DeckRow row={unreadRow("unread-alpha")} needle="" selected={false} onSelect={() => {}} index={0} />;
  render(<TooltipProvider delayDuration={150}>{row}</TooltipProvider>);
  return screen.getByRole("button", { name });
}

function paneReadsTheWord() {
  expect(renderDetailPane().textContent ?? "", "the pane reads the word").toContain(WORD);
}

function paneNeverPrintsNull() {
  expect(renderDetailPane().textContent ?? "").not.toMatch(BAD_WORD);
}

function labelReadsTheWord() {
  expect(renderDeckRow(`unread-alpha, ${WORD}`), "the button is named with the word").toBeTruthy();
}

function labelNeverPrintsNull() {
  expect(renderDeckRow().getAttribute("aria-label") ?? "").not.toMatch(BAD_WORD);
}

function rowTextNeverPrintsNull() {
  const text = renderDeckRow().textContent ?? "";
  expect(text).toContain("unread-alpha");
  expect(text).not.toMatch(BAD_WORD);
}

describe("the detail pane with a null stage", () => {
  it("reads the words stage unread beside the design name", paneReadsTheWord);
  it("never prints null or undefined", paneNeverPrintsNull);
});

describe("the deck row with a null stage", () => {
  it("reads the words stage unread in the aria label", labelReadsTheWord);
  it("never prints null or undefined in the aria label", labelNeverPrintsNull);
  it("never prints null or undefined in the row text", rowTextNeverPrintsNull);
});
