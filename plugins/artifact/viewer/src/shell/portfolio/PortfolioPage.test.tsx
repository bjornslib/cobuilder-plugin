import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PAGE_EVIDENCE_LINE, PAGE_HEADLINE, PAGE_NAME, PAGE_OUTCOME } from "@/data/testSupport/portfolio/page";
import { countPattern, memberHeading, memberSection, openPage, usePageFixture } from "../testSupport/portfolio/page";

usePageFixture();

async function keepsTheAddress() {
  await openPage();
  expect(window.location.hash).toBe(`#/portfolio/${PAGE_NAME}`);
  expect(screen.queryByRole("heading", { name: /^Portfolios$/i }), "the page is not the list").toBeNull();
}

async function showsTheOutcome() {
  await openPage();
  expect(screen.queryByText(PAGE_OUTCOME)).not.toBeNull();
}

async function showsTheEvidenceLineAndTheHeadline() {
  await openPage();
  expect(document.body.textContent).toContain(PAGE_EVIDENCE_LINE);
  expect(document.body.textContent).toContain(PAGE_HEADLINE);
}

async function showsOneH2ForEachMember() {
  await openPage();
  for (const program of ["beta", "plan-only", "quiet"]) memberHeading(program);
}

async function showsTheStageOfAMember() {
  await openPage();
  expect(memberSection("beta").textContent).toContain("build");
}

async function showsTheCountsOfAMember() {
  await openPage();
  const text = memberSection("beta").textContent ?? "";
  expect(text).toMatch(countPattern("merged", 3));
  expect(text).toMatch(countPattern("in progress", 1));
  expect(text).toMatch(countPattern("planned", 2));
  expect(memberSection("plan-only").textContent ?? "").toMatch(countPattern("validated", 1));
}

async function hidesTheRail() {
  await openPage();
  expect(screen.queryByRole("navigation", { name: "Work sections" })).toBeNull();
}

describe("the page", () => {
  it("shows the title as the h1 and keeps the address", keepsTheAddress);
  it("shows the outcome", showsTheOutcome);
  it("shows the evidence line and the headline of the slice counts", showsTheEvidenceLineAndTheHeadline);
  it("shows one h2 for each member", showsOneH2ForEachMember);
  it("shows the stage of a member", showsTheStageOfAMember);
  it("shows the counts of a member", showsTheCountsOfAMember);
  it("hides the work rail, because the page names no work item", hidesTheRail);
});
