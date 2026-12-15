import type { PortfolioRows } from "@/data/portfolio";
import type { EpicWord, PortfolioDrift, PortfolioEntity, PortfolioEpic, PortfolioMark, PortfolioMember, SliceState } from "@/data/types";

import { routeHref } from "../model";
import { portfolioHash, type PortfolioAddress } from "./address";

export interface PortfolioListRow {
  name: string;
  title: string;
  outcome: string;
  status: "ok" | "invalid";
  /** The reason an invalid portfolio gives, or null. */
  reason: string | null;
  href: string;
  counts: Record<SliceState, number> | null;
}

export interface PortfolioListModel {
  rows: PortfolioListRow[];
  emptyReason: string | null;
}

export const EMPTY_REASON = "No portfolio file exists in docs/architecture/portfolios.";

function listRowOf(portfolio: PortfolioEntity): PortfolioListRow {
  const valid = portfolio.status === "ok";
  return {
    name: portfolio.name,
    title: portfolio.title,
    outcome: portfolio.outcome,
    status: portfolio.status,
    reason: valid ? null : (portfolio.reason ?? null),
    href: portfolioHash(portfolio.name),
    counts: valid ? (portfolio.totals?.slices ?? null) : null,
  };
}

export function portfolioListModelOf(rows: PortfolioRows): PortfolioListModel {
  return {
    rows: rows.portfolios.map(listRowOf),
    emptyReason: rows.portfolios.length === 0 ? EMPTY_REASON : null,
  };
}

/** The name that an address asks for and the index lacks, or null. */
export function unknownPortfolioOf(rows: PortfolioRows, address: PortfolioAddress): string | null {
  if (address.kind === "list") return null;
  return rows.portfolios.some((portfolio) => portfolio.name === address.name) ? null : address.name;
}

export interface EpicRowModel {
  id: string;
  label: string;
  state: EpicWord;
  marks: PortfolioMark[];
  evidence: string;
  /** The epic page of a design member, or null for a member that is a plan folder. */
  href: string | null;
}

export interface MemberRowModel {
  program: string;
  stage: string | null;
  counts: Record<SliceState, number>;
  epics: EpicRowModel[];
  left: { date: string; reason: string } | null;
}

/** A behind line reads `integrated` in the integration branch. Any other drift line is table drift. */
export type DriftKind = "table drift" | "behind line";

export interface DriftLineModel {
  id: string;
  kind: DriftKind;
  tableSays: string;
  derived: string;
  repair: string;
}

export interface PortfolioPageModel {
  name: string;
  title: string;
  outcome: string;
  status: "ok" | "invalid";
  reason: string | null;
  evidenceLine: string;
  /** The steps that repair the evidence, or an empty list when the tracker reads ok. */
  repairSteps: string[];
  headline: string;
  members: MemberRowModel[];
  left: MemberRowModel[];
  drift: DriftLineModel[];
  warnings: string[];
  unmatchedPullRequests: number[];
  /** The programs in no portfolio: each design that no member of any portfolio names, in name order. */
  programsInNoPortfolio: string[];
}

const DOCTOR_STEP = "Run tracker.py doctor and read its output.";
const UNREADABLE_STEPS = [
  DOCTOR_STEP,
  "Follow the section Unreadable store of tracker-adapter-beads.md. It asks for your consent before it changes the repo.",
  "Build the index again, then reload this page.",
];
const NO_TRACKER_STEPS = [
  DOCTOR_STEP + " Exit code 2 means that no tracker is configured.",
  "Set up a tracker as tracker-usage.md says, then build the index again and reload this page.",
];

const HEADLINE_STATES: SliceState[] = ["integrated", "validated", "in progress", "planned", "unknown"];

function listOf(parts: string[]): string {
  if (parts.length < 3) return parts.join(" and ");
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

function headlineOf(portfolio: PortfolioEntity): string {
  const slices = portfolio.totals?.slices;
  if (!slices) return "";
  const total = [...HEADLINE_STATES, "merged" as const].reduce((sum, state) => sum + slices[state], 0);
  const parts = [`${slices.merged} of ${total} slices merged`];
  for (const state of HEADLINE_STATES) if (slices[state] > 0) parts.push(`${slices[state]} ${state}`);
  if (slices.cut > 0) parts.push(`${slices.cut} cut outside the total`);
  return listOf(parts);
}

export function evidenceLineOf(portfolio: PortfolioEntity): string {
  const { tracker, merged_pull_requests: merged } = portfolio.evidence;
  const pulls = merged === null ? "no evidence file" : `file dated ${merged}`;
  const why = portfolio.evidence.reason === null ? "" : ` (${portfolio.evidence.reason})`;
  return `Evidence: tracker ${tracker}${why}. Merged pull requests: ${pulls}`;
}

export function repairStepsOf(portfolio: PortfolioEntity): string[] {
  if (portfolio.evidence.tracker === "unreadable") return UNREADABLE_STEPS;
  return portfolio.evidence.tracker === "none" ? NO_TRACKER_STEPS : [];
}

function programsInNoPortfolioOf(rows: PortfolioRows, designIds: ReadonlySet<string>): string[] {
  const held = new Set(rows.portfolios.flatMap((portfolio) => portfolio.members.map((member) => member.program)));
  return [...designIds].filter((id) => !held.has(id)).sort();
}

function epicRowOf(epic: PortfolioEpic, designIds: ReadonlySet<string>): EpicRowModel {
  const [owner, epicId] = epic.id.split("/");
  return {
    id: epic.id,
    label: epicId,
    state: epic.state,
    marks: epic.marks,
    evidence: epic.evidence,
    href: designIds.has(owner) ? routeHref(owner, "build", `epics/${epicId}`) : null,
  };
}

function memberRowOf(member: PortfolioMember, portfolio: PortfolioEntity, designIds: ReadonlySet<string>): MemberRowModel {
  return {
    program: member.program,
    stage: member.stage,
    counts: member.slices,
    epics: portfolio.epics.filter((epic) => epic.member === member.program).map((epic) => epicRowOf(epic, designIds)),
    left: member.left,
  };
}

function identityOf(portfolio: PortfolioEntity) {
  const { name, title, outcome, status } = portfolio;
  return { name, title, outcome, status, reason: status === "invalid" ? (portfolio.reason ?? null) : null };
}

function driftLineOf(line: PortfolioDrift): DriftLineModel {
  const kind: DriftKind = line.derived === "integrated" ? "behind line" : "table drift";
  return { id: line.id, kind, tableSays: line.table_says, derived: line.derived, repair: line.repair };
}

function problemsOf(portfolio: PortfolioEntity, rows: PortfolioRows, designIds: ReadonlySet<string>) {
  const valid = portfolio.status === "ok";
  return {
    evidenceLine: valid ? evidenceLineOf(portfolio) : "",
    repairSteps: valid ? repairStepsOf(portfolio) : [],
    drift: portfolio.drift.map(driftLineOf),
    warnings: portfolio.warnings,
    unmatchedPullRequests: portfolio.unmatched_pull_requests.map((one) => (typeof one === "number" ? one : one.number)),
    programsInNoPortfolio: valid ? programsInNoPortfolioOf(rows, designIds) : [],
  };
}

/** The page of one portfolio, or null when the rows hold no portfolio of that name. */
export function portfolioPageModelOf(rows: PortfolioRows, designIds: ReadonlySet<string>, name: string): PortfolioPageModel | null {
  const portfolio = rows.portfolios.find((one) => one.name === name);
  if (portfolio === undefined) return null;
  const all = portfolio.members.map((member) => memberRowOf(member, portfolio, designIds));
  return {
    ...identityOf(portfolio),
    ...problemsOf(portfolio, rows, designIds),
    headline: headlineOf(portfolio),
    members: all.filter((member) => member.left === null),
    left: all.filter((member) => member.left !== null),
  };
}
