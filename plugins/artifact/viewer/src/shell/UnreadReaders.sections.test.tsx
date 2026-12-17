/**
 * The Release status section and the gates section read the stage of a design. With a
 * null stage the Release status reads the words "stage unread", and neither section
 * prints "null" or "undefined".
 */

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { buildWorkItems } from "@/data/works";
import type { GateStep } from "@/data/types";

import { gatesOf, type WorkItem } from "./model";
import { GateSteps, NoGateRecord } from "./sections/gates";
import { ShippedSection } from "./sections/shipped";
import { installAdrs } from "./testSupport/App/fixtures";
import { renderAt } from "./testSupport/App/render";
import { installJsdomStubs } from "./testSupport/jsdom";
import { DRAWER_UNREAD_DESIGNS, DRAWER_UNREAD_INDEX } from "./testSupport/unread/fixtures";

const WORD = "stage unread";
const BAD_WORD = /\b(null|undefined)\b/;
const STEPS = [{ n: "1", name: "Intent", state: "approved" }] as unknown as GateStep[];

beforeAll(installJsdomStubs);

beforeEach(() => {
  window.INDEX = DRAWER_UNREAD_INDEX;
  window.DESIGNS = DRAWER_UNREAD_DESIGNS;
  installAdrs();
});

afterEach(cleanup);

function unreadWork(): WorkItem {
  const work = buildWorkItems(DRAWER_UNREAD_INDEX, DRAWER_UNREAD_DESIGNS).get("unread-alpha");
  if (work === undefined) throw new Error("the work item of the unread design is missing");
  return work;
}

function textOf(node: React.ReactNode): string {
  const { container } = render(<TooltipProvider delayDuration={150}>{node}</TooltipProvider>);
  return container.textContent ?? "";
}

function shippedReadsTheWord() {
  expect(textOf(<ShippedSection work={unreadWork()} />), "the section reads the word").toContain(WORD);
}

function shippedNeverPrintsNull() {
  expect(textOf(<ShippedSection work={unreadWork()} />)).not.toMatch(BAD_WORD);
}

function shippedDoesNotClaimTheStage() {
  expect(textOf(<ShippedSection work={unreadWork()} />)).not.toContain("The stage carries this section");
}

function noShippedGate() {
  expect(gatesOf(unreadWork()).shipped).toBe(false);
}

function noGateNoticeNeverPrintsNull() {
  expect(textOf(<NoGateRecord />)).not.toMatch(BAD_WORD);
}

function gateStepsNeverPrintNull() {
  expect(textOf(<GateSteps steps={STEPS} />)).not.toMatch(BAD_WORD);
}

async function rubricsRouteReadsTheWord() {
  renderAt("#/unread-alpha/rubrics");
  await waitFor(() => expect(document.getElementById("work-item-name")?.textContent?.trim()).toBe("unread-alpha"));
  const text = document.body.textContent ?? "";
  expect(text, "the page reads the word").toContain(WORD);
  expect(text, "the page prints no null").not.toMatch(BAD_WORD);
}

describe("the shipped section with a null stage", () => {
  it("reads the words stage unread in the release badge", shippedReadsTheWord);
  it("never prints null or undefined", shippedNeverPrintsNull);
  it("does not read as shipped", shippedDoesNotClaimTheStage);
});

describe("the gates section with a null stage", () => {
  it("opens no shipped gate for an unread design with no publication", noShippedGate);
  it("renders the no-gate notice with no null or undefined", noGateNoticeNeverPrintsNull);
  it("renders the gate steps with no null or undefined", gateStepsNeverPrintNull);
  it("reads the words stage unread beside the gates on the rubrics route", rubricsRouteReadsTheWord);
});
