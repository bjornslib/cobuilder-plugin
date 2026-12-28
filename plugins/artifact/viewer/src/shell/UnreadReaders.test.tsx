/**
 * More than ten files read `design.stage` as text. A null stage must read as the words
 * "stage unread" in each, and never as "null". The pure readers are called with a null
 * stage, and the shell is rendered on the route of an unread design.
 */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { DesignCard } from "@/components/work/DesignCard";
import { TooltipProvider } from "@/components/ui/tooltip";
import { buildWorkItems } from "@/data/works";

import { switcherList } from "./model";
import { boardStatus } from "./readiness/rows";
import { installAdrs } from "./testSupport/App/fixtures";
import { renderAt } from "./testSupport/App/render";
import { installJsdomStubs } from "./testSupport/jsdom";
import { DRAWER_UNREAD_DESIGNS, DRAWER_UNREAD_INDEX, unreadRow } from "./testSupport/unread/fixtures";

const WORD = "stage unread";

beforeAll(installJsdomStubs);

beforeEach(() => {
  window.INDEX = DRAWER_UNREAD_INDEX;
  window.DESIGNS = DRAWER_UNREAD_DESIGNS;
  installAdrs();
});

afterEach(cleanup);

function readsAsTheWord() {
  const row = unreadRow("unread-alpha");
  expect(boardStatus({ kind: "design", row })).toBe(WORD);
}

function switcherReadsTheWord() {
  const works = buildWorkItems(DRAWER_UNREAD_INDEX, DRAWER_UNREAD_DESIGNS);
  const listed = switcherList(works).designs.find((design) => design.id === "unread-alpha");
  expect(listed?.stage).toBe(WORD);
}

function cardReadsTheWord() {
  render(
    <TooltipProvider delayDuration={150}>
      <DesignCard row={unreadRow("unread-alpha")} />
    </TooltipProvider>,
  );
  expect(screen.getByText("unread-alpha")).toBeTruthy();
  expect(document.body.textContent ?? "", "the card reads the word").toContain(WORD);
  expect(document.body.textContent ?? "", "the card never prints null").not.toMatch(/\bnull\b/);
}

async function shellReadsTheWord() {
  renderAt("#/unread-alpha/intent");
  await waitFor(() => expect(document.getElementById("work-item-name")?.textContent?.trim()).toBe("unread-alpha"));
  const text = document.body.textContent ?? "";
  expect(text, "the top bar reads the word").toContain(WORD);
  expect(text, "no reader prints null").not.toMatch(/\bnull\b/);
}

describe("a reader of design.stage with a null stage", () => {
  it("returns the word from the readiness status", readsAsTheWord);
  it("returns the word from the switcher list", switcherReadsTheWord);
  it("prints the word on the design card", cardReadsTheWord);
  it("prints the word in the shell on the route of an unread design", shellReadsTheWord);
});
