import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  BARE_EVIDENCE_LINE,
  BARE_NAME,
  BARE_TITLE,
  BEHIND_DRIFT,
  DEGRADED_EVIDENCE_LINE,
  DEGRADED_NAME,
  DEGRADED_TITLE,
  INVALID_REASON,
  INVALID_TITLE,
  TABLE_DRIFT,
  WARNINGS,
} from "@/data/testSupport/portfolio/drift";
import { LEFT_REASON, PAGE_HEADLINE } from "@/data/testSupport/portfolio/page";
import { groupOf, holderOf, openDrift, useDriftFixture } from "../testSupport/portfolio/drift";

useDriftFixture();

const REPAIR_COMMAND = /tracker\.py doctor/;

function bodyText(): string {
  return document.body.textContent ?? "";
}

async function showsTheTableDriftLine() {
  await openDrift(DEGRADED_NAME, DEGRADED_TITLE);
  const line = holderOf([TABLE_DRIFT.id, TABLE_DRIFT.table_says, TABLE_DRIFT.derived, TABLE_DRIFT.repair], [BEHIND_DRIFT.repair]);
  expect(line.textContent).toContain(TABLE_DRIFT.repair);
}

async function showsTheBehindLine() {
  await openDrift(DEGRADED_NAME, DEGRADED_TITLE);
  holderOf([BEHIND_DRIFT.id, BEHIND_DRIFT.table_says, BEHIND_DRIFT.derived, BEHIND_DRIFT.repair], [TABLE_DRIFT.repair]);
}

async function showsEachWarning() {
  await openDrift(DEGRADED_NAME, DEGRADED_TITLE);
  for (const warning of WARNINGS) expect(bodyText(), `the warning ${warning}`).toContain(warning);
}

async function showsNoDriftTextOnACleanPortfolio() {
  await openDrift(BARE_NAME, BARE_TITLE);
  expect(bodyText()).not.toContain(TABLE_DRIFT.repair);
  expect(bodyText()).not.toContain(WARNINGS[0]);
}

async function listsTheProgramsInNoPortfolio() {
  await openDrift(DEGRADED_NAME, DEGRADED_TITLE);
  const group = groupOf(/^Programs in no portfolio$/i, ["alpha", "gamma", "delta"]);
  expect(group.textContent).not.toContain("beta");
  expect(group.textContent).not.toContain("quiet");
}

async function keepsTheLeftMembers() {
  await openDrift(DEGRADED_NAME, DEGRADED_TITLE);
  const group = groupOf(/^Left$/, ["old-sn", LEFT_REASON]);
  expect(group.textContent).toContain("2026-11-02");
}

async function showsTheReasonOfAnInvalidPortfolio() {
  await openDrift("legacy-sn", INVALID_TITLE);
  expect(bodyText()).toContain(INVALID_REASON);
}

async function showsNoCountsOnAnInvalidPortfolio() {
  await openDrift("legacy-sn", INVALID_TITLE);
  expect(bodyText()).toContain(INVALID_REASON);
  expect(bodyText(), "no headline of slice counts").not.toMatch(/\d+ of \d+ slices/);
  expect(bodyText(), "no member count line").not.toContain("No slice is counted.");
  expect(screen.queryAllByRole("heading", { level: 2 }).map((one) => one.textContent), "no member head").toEqual([]);
}

async function showsTheEvidenceHeaderOfAnUnreadableTracker() {
  await openDrift(DEGRADED_NAME, DEGRADED_TITLE);
  expect(bodyText()).toContain(DEGRADED_EVIDENCE_LINE);
}

async function showsTheRepairStepsOfAnUnreadableTracker() {
  await openDrift(DEGRADED_NAME, DEGRADED_TITLE);
  const steps = document.querySelector("ol");
  expect(steps, "an ordered list of repair steps").not.toBeNull();
  expect(steps?.textContent).toMatch(REPAIR_COMMAND);
  expect(steps?.textContent).toContain("tracker-adapter-beads.md");
}

async function showsTheRepairStepsOfNoTracker() {
  await openDrift(BARE_NAME, BARE_TITLE);
  expect(bodyText()).toContain(BARE_EVIDENCE_LINE);
  const steps = document.querySelector("ol");
  expect(steps, "an ordered list of repair steps").not.toBeNull();
  expect(steps?.textContent).toMatch(REPAIR_COMMAND);
}

async function putsTheHeaderAboveTheHeadline() {
  await openDrift(DEGRADED_NAME, DEGRADED_TITLE);
  const steps = document.querySelector("ol");
  expect(steps, "an ordered list of repair steps").not.toBeNull();
  const headline = holderOf([PAGE_HEADLINE]);
  expect(steps?.compareDocumentPosition(headline) ?? 0, "the repair steps come before the headline").toBe(Node.DOCUMENT_POSITION_FOLLOWING);
}

describe("the drift lines", () => {
  it("shows a table drift line with its slice, its table word, its derived word, and its repair command", showsTheTableDriftLine);
  it("shows a behind line with its own words and its own repair command", showsTheBehindLine);
  it("shows no drift line and no warning on a portfolio that holds none", showsNoDriftTextOnACleanPortfolio);
});

describe("the warnings and the lists", () => {
  it("shows each warning of the portfolio", showsEachWarning);
  it("lists the programs that no portfolio holds, and not a member", listsTheProgramsInNoPortfolio);
  it("lists the members that left with their date and reason", keepsTheLeftMembers);
});

describe("an invalid portfolio", () => {
  it("shows its reason", showsTheReasonOfAnInvalidPortfolio);
  it("shows the reason in place of the counts and the member rows", showsNoCountsOnAnInvalidPortfolio);
});

describe("the evidence header", () => {
  it("names an unreadable tracker with its reason and states that no evidence file exists", showsTheEvidenceHeaderOfAnUnreadableTracker);
  it("shows the repair steps of an unreadable tracker, with the doctor command and the adapter note", showsTheRepairStepsOfAnUnreadableTracker);
  it("shows the repair steps of a build with no tracker", showsTheRepairStepsOfNoTracker);
  it("puts the header and the steps above the headline", putsTheHeaderAboveTheHeadline);
});
