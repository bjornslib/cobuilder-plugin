import { describe, expect, it } from "vitest";

import { resolvedJoinsOf } from "@/data/joins";
import {
  EXAMPLE_HEADLINE,
  EXAMPLE_TOTALS,
  PAGE_DESIGN_IDS,
  PAGE_EVIDENCE_LINE,
  PAGE_HEADLINE,
  PAGE_INDEX,
  PAGE_NAME,
  PAGE_OUTCOME,
  PAGE_PORTFOLIO,
  PAGE_TITLE,
} from "@/data/testSupport/portfolio/page";
import { loadModule } from "@/data/testSupport/portfolio/load";

interface EpicRow {
  id: string;
  label: string;
  state: string;
  marks: string[];
  evidence: string;
  href: string | null;
}
interface MemberRow {
  program: string;
  stage: string | null;
  counts: Record<string, number>;
  epics: EpicRow[];
}
interface PageModel {
  name: string;
  title: string;
  outcome: string;
  status: string;
  reason: string | null;
  evidenceLine: string;
  headline: string;
  members: MemberRow[];
  left: MemberRow[];
}
type ModelOf = (rows: { portfolios: unknown[] }, designIds: ReadonlySet<string>, name: string) => PageModel | null;

async function pageModel(portfolio: unknown = PAGE_PORTFOLIO, name = PAGE_NAME): Promise<PageModel | null> {
  const module = await loadModule<{ portfolioPageModelOf?: ModelOf }>("shell/portfolio/portfolioModel");
  expect(typeof module.portfolioPageModelOf, "portfolioModel.ts exports portfolioPageModelOf").toBe("function");
  return (module.portfolioPageModelOf as ModelOf)({ portfolios: [portfolio] }, PAGE_DESIGN_IDS, name);
}

async function loaded(portfolio: unknown = PAGE_PORTFOLIO): Promise<PageModel> {
  const model = await pageModel(portfolio);
  expect(model, "the page model of a name that the rows hold").not.toBeNull();
  return model as PageModel;
}

async function memberOf(program: string): Promise<MemberRow> {
  const member = (await loaded()).members.find((one) => one.program === program);
  expect(member, `the member ${program}`).toBeTruthy();
  return member as MemberRow;
}

async function copiesTheIdentity() {
  expect(await loaded()).toMatchObject({ name: PAGE_NAME, title: PAGE_TITLE, outcome: PAGE_OUTCOME, status: "ok", reason: null });
}

async function givesNullForAnUnknownName() {
  expect(await pageModel(PAGE_PORTFOLIO, "nope")).toBeNull();
}

async function buildsTheHeadlines() {
  expect((await loaded()).headline).toBe(PAGE_HEADLINE);
  expect((await loaded({ ...PAGE_PORTFOLIO, totals: EXAMPLE_TOTALS })).headline).toBe(EXAMPLE_HEADLINE);
}

async function dropsZeroStatesAndStatesNoPercentage() {
  const { headline } = await loaded();
  expect(headline).not.toMatch(/integrated|cut|unknown|%/);
}

async function listsTheMembers() {
  const model = await loaded();
  expect(model.members.map((one) => one.program)).toEqual(["beta", "plan-only", "quiet"]);
  expect((await memberOf("beta")).stage).toBe("build");
  expect((await memberOf("plan-only")).stage).toBeNull();
}

async function copiesTheMemberCounts() {
  expect((await memberOf("beta")).counts).toEqual(PAGE_PORTFOLIO.members[0].slices);
  expect((await memberOf("plan-only")).counts).toEqual(PAGE_PORTFOLIO.members[1].slices);
}

async function movesALeftMember() {
  const model = await loaded();
  expect(model.left.map((one) => one.program)).toEqual(["old-sn"]);
  expect(model.members.map((one) => one.program)).not.toContain("old-sn");
}

async function groupsTheEpics() {
  expect((await memberOf("beta")).epics.map((one) => one.id)).toEqual(["beta/E1", "beta/E2", "beta/E3"]);
  expect((await memberOf("plan-only")).epics.map((one) => one.id)).toEqual(["plan-only/E9"]);
  expect((await memberOf("quiet")).epics).toEqual([]);
}

async function copiesStateMarksAndEvidence() {
  const [first, second] = (await memberOf("beta")).epics;
  expect(first).toMatchObject({ state: "merged", marks: [], evidence: "tracker" });
  expect(second).toMatchObject({ state: "in progress", marks: ["partial merge", "table drift"], evidence: "integration branch" });
}

async function labelsEachEpic() {
  const rows = (await memberOf("beta")).epics;
  expect(rows.map((one) => one.label.includes(one.id.split("/")[1]))).toEqual([true, true, true]);
}

async function givesTheHrefsOfDesignMembersOnly() {
  expect((await memberOf("beta")).epics.map((one) => one.href)).toEqual(["#/beta/build/epics/E1", "#/beta/build/epics/E2", "#/beta/build/epics/E3"]);
  expect((await memberOf("plan-only")).epics[0].href).toBeNull();
}

async function countedEpicOf(designIds: ReadonlySet<string>): Promise<EpicRow> {
  const module = await loadModule<{ portfolioPageModelOf?: ModelOf }>("shell/portfolio/portfolioModel");
  const counted = { ...PAGE_PORTFOLIO.epics[1], id: "beta/E2", member: "alpha" };
  const portfolio = { ...PAGE_PORTFOLIO, members: [{ ...PAGE_PORTFOLIO.members[0], program: "alpha" }], epics: [counted] };
  const model = (module.portfolioPageModelOf as ModelOf)({ portfolios: [portfolio] }, designIds, PAGE_NAME);
  return (model as PageModel).members[0].epics[0];
}

async function linksACountedEpicToTheOwner() {
  expect((await countedEpicOf(PAGE_DESIGN_IDS)).href).toBe("#/beta/build/epics/E2");
  expect((await countedEpicOf(new Set(["alpha"]))).href).toBeNull();
}

async function copiesTheStateOfTheJoin() {
  const joins = resolvedJoinsOf(PAGE_INDEX);
  for (const row of (await memberOf("beta")).epics) {
    const epic = PAGE_INDEX.entities.epic.find((one) => one.id === row.id);
    expect(row.state, `the state of ${row.id}`).toBe(joins.epicState(epic as NonNullable<typeof epic>).state);
  }
}

describe("the page model", () => {
  it("copies the name, the title, the outcome, and the status", copiesTheIdentity);
  it("gives null for a name that the rows do not hold", givesNullForAnUnknownName);
  it("gives the evidence line of a readable tracker", async () => expect((await loaded()).evidenceLine).toBe(PAGE_EVIDENCE_LINE));
  it("builds the headline from the totals, and the example of the epic design with cut outside the total", buildsTheHeadlines);
  it("leaves a state with a zero count out of the headline and states no percentage", dropsZeroStatesAndStatesNoPercentage);
  it("lists the members in file order with their stage", listsTheMembers);
});

describe("the page model of the members and the epics", () => {
  it("copies the counts of each member", copiesTheMemberCounts);
  it("moves a member that left from the members to the left list", movesALeftMember);
  it("groups the epics under the member that counts them", groupsTheEpics);
  it("copies the state, the marks, and the evidence of each epic", copiesStateMarksAndEvidence);
  it("labels each epic with its own epic id", labelsEachEpic);
  it("gives the href of the epic page to a design member and none to a plan folder", givesTheHrefsOfDesignMembersOnly);
  it("links an epic that a member counts to the epic page of the program that owns the epic", linksACountedEpicToTheOwner);
  it("holds the state that joins.epic_status gives for the same epic", copiesTheStateOfTheJoin);
});
