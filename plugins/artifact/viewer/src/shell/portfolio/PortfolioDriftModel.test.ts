import { describe, expect, it } from "vitest";

import {
  BARE_EVIDENCE_LINE,
  BARE_NAME,
  BARE_PORTFOLIO,
  BEHIND_DRIFT,
  DEGRADED_EVIDENCE_LINE,
  DEGRADED_NAME,
  DEGRADED_PORTFOLIO,
  TABLE_DRIFT,
  UNMATCHED,
  WARNINGS,
} from "@/data/testSupport/portfolio/drift";
import { loadModule } from "@/data/testSupport/portfolio/load";
import { PAGE_DESIGN_IDS, PAGE_NAME, PAGE_PORTFOLIO } from "@/data/testSupport/portfolio/page";

interface PageModel {
  evidenceLine: string;
  repairSteps: string[];
  drift: unknown[];
  warnings: string[];
  unmatchedPullRequests: number[];
  programsInNoPortfolio: string[];
}
type ModelOf = (rows: { portfolios: unknown[] }, designIds: ReadonlySet<string>, name: string) => PageModel | null;

async function modelOf(portfolios: unknown[], name: string, designIds: ReadonlySet<string> = PAGE_DESIGN_IDS): Promise<PageModel> {
  const module = await loadModule<{ portfolioPageModelOf?: ModelOf }>("shell/portfolio/portfolioModel");
  expect(typeof module.portfolioPageModelOf, "portfolioModel.ts exports portfolioPageModelOf").toBe("function");
  const model = (module.portfolioPageModelOf as ModelOf)({ portfolios }, designIds, name);
  expect(model, `the page model of ${name}`).not.toBeNull();
  return model as PageModel;
}

const degraded = () => modelOf([DEGRADED_PORTFOLIO, BARE_PORTFOLIO], DEGRADED_NAME);

async function buildsTheEvidenceLines() {
  expect((await degraded()).evidenceLine).toBe(DEGRADED_EVIDENCE_LINE);
  expect((await modelOf([BARE_PORTFOLIO], BARE_NAME)).evidenceLine).toBe(BARE_EVIDENCE_LINE);
}

async function givesRepairStepsForAnUnreadableTracker() {
  const steps = (await degraded()).repairSteps;
  expect(Array.isArray(steps), "repairSteps is a list").toBe(true);
  expect(steps.length).toBeGreaterThan(0);
  const text = steps.join("\n");
  expect(text).toContain("tracker.py doctor");
  expect(text).toContain("tracker-adapter-beads.md");
}

async function givesRepairStepsForNoTracker() {
  const steps = (await modelOf([BARE_PORTFOLIO], BARE_NAME)).repairSteps;
  expect(Array.isArray(steps), "repairSteps is a list").toBe(true);
  expect(steps.length).toBeGreaterThan(0);
  expect(steps.join("\n")).toContain("tracker.py doctor");
}

async function givesNoRepairStepsForAReadableTracker() {
  expect((await modelOf([PAGE_PORTFOLIO], PAGE_NAME)).repairSteps).toEqual([]);
}

async function copiesTheDriftLines() {
  const drift = (await degraded()).drift;
  expect(Array.isArray(drift), "drift is a list").toBe(true);
  expect(drift).toHaveLength(2);
  const [first, second] = drift.map((row) => JSON.stringify(row));
  for (const word of Object.values(TABLE_DRIFT)) expect(first, `the drift line of ${TABLE_DRIFT.id} holds ${word}`).toContain(word);
  for (const word of Object.values(BEHIND_DRIFT)) expect(second, `the drift line of ${BEHIND_DRIFT.id} holds ${word}`).toContain(word);
}

async function givesNoDriftForACleanPortfolio() {
  expect((await modelOf([PAGE_PORTFOLIO], PAGE_NAME)).drift).toEqual([]);
}

async function copiesTheWarningsAndTheUnmatchedPullRequests() {
  const model = await degraded();
  expect(model.warnings).toEqual(WARNINGS);
  expect(model.unmatchedPullRequests).toEqual(UNMATCHED);
}

async function listsTheProgramsOfNoPortfolio() {
  const model = await modelOf([PAGE_PORTFOLIO], PAGE_NAME);
  expect(Array.isArray(model.programsInNoPortfolio), "programsInNoPortfolio is a list").toBe(true);
  expect([...model.programsInNoPortfolio].sort()).toEqual(["alpha", "delta", "gamma"]);
}

async function countsAMemberOfAnotherPortfolio() {
  const other = { ...PAGE_PORTFOLIO, id: "other", name: "other", members: [{ ...PAGE_PORTFOLIO.members[0], program: "alpha" }] };
  const model = await modelOf([PAGE_PORTFOLIO, other], PAGE_NAME);
  expect(Array.isArray(model.programsInNoPortfolio), "programsInNoPortfolio is a list").toBe(true);
  expect([...model.programsInNoPortfolio].sort()).toEqual(["delta", "gamma"]);
}

async function givesNoProgramWhenEveryProgramBelongs() {
  const model = await modelOf([PAGE_PORTFOLIO], PAGE_NAME, new Set(["beta"]));
  expect(model.programsInNoPortfolio).toEqual([]);
}

describe("the page model of the problems", () => {
  it("builds the evidence line with the reason of an unreadable tracker and with no tracker", buildsTheEvidenceLines);
  it("gives the doctor command and the adapter note as the repair steps of an unreadable tracker", givesRepairStepsForAnUnreadableTracker);
  it("gives the doctor command as the repair step of a build with no tracker", givesRepairStepsForNoTracker);
  it("gives no repair step for a readable tracker", givesNoRepairStepsForAReadableTracker);
  it("copies each drift line with its slice, its words, and its repair command", copiesTheDriftLines);
  it("gives no drift line for a portfolio that holds none", givesNoDriftForACleanPortfolio);
  it("copies the warnings and the unmatched pull requests", copiesTheWarningsAndTheUnmatchedPullRequests);
  it("lists the designs that no portfolio holds as members", listsTheProgramsOfNoPortfolio);
  it("leaves out a design that a member of another portfolio names", countsAMemberOfAnotherPortfolio);
  it("gives an empty list when every design belongs to a portfolio", givesNoProgramWhenEveryProgramBelongs);
});
