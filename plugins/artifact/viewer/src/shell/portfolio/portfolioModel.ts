import type { PortfolioRows } from "@/data/portfolio";
import type { EpicWord, PortfolioEntity, PortfolioEpic, PortfolioMark, PortfolioMember, SliceState } from "@/data/types";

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

export interface PortfolioPageModel {
  name: string;
  title: string;
  outcome: string;
  status: "ok" | "invalid";
  reason: string | null;
  evidenceLine: string;
  headline: string;
  members: MemberRowModel[];
  left: MemberRowModel[];
}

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

function evidenceLineOf(portfolio: PortfolioEntity): string {
  const { tracker, merged_pull_requests: merged } = portfolio.evidence;
  const pulls = merged === null ? "not known" : `file dated ${merged}`;
  return `Evidence: tracker ${tracker}. Merged pull requests: ${pulls}`;
}

function epicRowOf(epic: PortfolioEpic, designIds: ReadonlySet<string>): EpicRowModel {
  const epicId = epic.id.slice(epic.id.indexOf("/") + 1);
  return {
    id: epic.id,
    label: epicId,
    state: epic.state,
    marks: epic.marks,
    evidence: epic.evidence,
    href: designIds.has(epic.member) ? routeHref(epic.member, "build", `epics/${epicId}`) : null,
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

/** The page of one portfolio, or null when the rows hold no portfolio of that name. */
export function portfolioPageModelOf(rows: PortfolioRows, designIds: ReadonlySet<string>, name: string): PortfolioPageModel | null {
  const portfolio = rows.portfolios.find((one) => one.name === name);
  if (portfolio === undefined) return null;
  const all = portfolio.members.map((member) => memberRowOf(member, portfolio, designIds));
  return {
    ...identityOf(portfolio),
    evidenceLine: evidenceLineOf(portfolio),
    headline: headlineOf(portfolio),
    members: all.filter((member) => member.left === null),
    left: all.filter((member) => member.left !== null),
  };
}
