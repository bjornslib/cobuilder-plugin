import type { BoardRows } from "@/data/types/board";
import type { PortfolioEntity } from "@/data/types/portfolio";

import { defaultHide, type BoardAddress } from "./address";
import { epicColumns, matchedEpics, matchedSlices, sliceColumns } from "./epicBoard";
import { evidenceLineOf, repairStepsOf } from "../portfolio/portfolioModel";
import { hasMember, memberScopeOf, portfolioColumns, portfolioSliceColumns } from "./portfolioBoard";
import { matchedOrphans, noProgramOf, orphanColumns } from "./orphanBoard";
import { programCardOf, programCardsInOrder, programColumns, programRowsOf, type ProgramRows } from "./programBoard";
import { programMatches, textMatches } from "./search";
import type { AddressNotice, BoardBuildTime, BoardColumn, BoardCount, BoardCounts, BoardEvidence, BoardModel, ProgramCardModel } from "./shape";

type BoardDraft = Omit<BoardModel, "builtAt" | "addressNotice">;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function visibleOf(columns: BoardColumn[]): BoardColumn[] {
  return columns.filter((column) => !column.hidden);
}

function shownCards(columns: BoardColumn[]): ProgramCardModel[] {
  return visibleOf(columns).flatMap((column) => column.cards.flatMap((one) => (one.kind === "program" ? [one.card] : [])));
}

function countsOf(rows: BoardRows, staged: ProgramRows[], shown: ProgramCardModel[]): Required<BoardCounts> {
  const designs = new Set(staged.map((program) => program.design.id));
  return {
    programs: { shown: shown.length, total: staged.length },
    epics: { shown: shown.reduce((sum, card) => sum + card.program.epics.length, 0), total: rows.epics.filter((epic) => designs.has(epic.design)).length },
    slices: { shown: shown.reduce((sum, card) => sum + card.program.slices.length, 0), total: rows.slices.filter((slice) => designs.has(slice.feature)).length },
  };
}

function programBoardOf(rows: BoardRows, address: BoardAddress): BoardDraft {
  const programs = programRowsOf(rows).filter((program) => program.design.stage !== null);
  const cards = programCardsInOrder(programs.map(programCardOf), address.order);
  const matched = programs.filter((program) => programMatches(program, address.q));
  const columns = programColumns(cards, new Set(matched.map((program) => program.design.id)), address);
  const counts = countsOf(rows, programs, shownCards(columns));
  const { shown, total } = counts.programs;
  const noProgram = noProgramOf(rows, address.q);
  return { address, level: "programs", subject: null, cards: address.cards, columns, counts, shown, total, unjoinedNote: null, noProgram, evidence: null, unread: rows.programs.filter((design) => design.stage === null && textMatches(design.name, address.q)) };
}

function pairOf(columns: BoardColumn[], total: number): BoardCount {
  return { shown: visibleOf(columns).reduce((sum, column) => sum + column.count, 0), total };
}

function unjoinedNoteOf(count: number): string | null {
  if (count === 0) return null;
  const subject = count === 1 ? "1 slice joins" : `${count} slices join`;
  return `${subject} no epic. Switch to Slices to see them.`;
}

function epicBoardOf(address: BoardAddress, program: ProgramRows): BoardDraft {
  const epics = epicColumns(program, matchedEpics(program, address.q), address);
  const slices = sliceColumns(program, matchedSlices(program, address.q), address);
  const counts = { epics: pairOf(epics, program.epics.length), slices: pairOf(slices, program.slices.length) };
  const onSlices = address.cards === "slices";
  const { shown, total } = onSlices ? counts.slices : counts.epics;
  const unjoinedNote = onSlices ? null : unjoinedNoteOf(program.unjoined.length);
  const columns = onSlices ? slices : epics;
  return { address, level: "epics", subject: program.design.name, cards: address.cards, columns, counts, shown, total, unjoinedNote, noProgram: null, evidence: null, unread: [] };
}

function orphanBoardOf(rows: BoardRows, address: BoardAddress): BoardDraft {
  const columns = orphanColumns(rows, matchedOrphans(rows, address.q), address);
  const slices = pairOf(columns, rows.orphanSlices.length);
  const { shown, total } = slices;
  return { address, level: "orphans", subject: "No program", cards: address.cards, columns, counts: { slices }, shown, total, unjoinedNote: null, noProgram: null, evidence: null, unread: [] };
}

function portfolioOf(rows: BoardRows, address: BoardAddress): PortfolioEntity | undefined {
  if (address.level !== "portfolio") return undefined;
  return (rows.portfolios ?? []).find((portfolio) => portfolio.name === address.portfolio);
}

function evidenceOf(portfolio: PortfolioEntity): BoardEvidence | null {
  if (portfolio.status === "invalid") return null;
  return { line: evidenceLineOf(portfolio), steps: repairStepsOf(portfolio), warnings: portfolio.warnings.length, portfolio: portfolio.name };
}

function portfolioBoardOf(rows: BoardRows, address: BoardAddress, portfolio: PortfolioEntity): BoardDraft {
  const valid = portfolio.status !== "invalid";
  const designIds = new Set(rows.programs.map((design) => design.id));
  const scoped = memberScopeOf(portfolio, address.member);
  const epicColumns = valid ? portfolioColumns(scoped, address, designIds) : [];
  const sliceColumns = valid ? portfolioSliceColumns(scoped, address, designIds) : [];
  const counts = { epics: pairOf(epicColumns, valid ? scoped.epics.length : 0), slices: pairOf(sliceColumns, valid ? scoped.slices.length : 0) };
  const onSlices = address.cards === "slices";
  const { shown, total } = onSlices ? counts.slices : counts.epics;
  const columns = onSlices ? sliceColumns : epicColumns;
  return { address, level: "portfolio", subject: portfolio.title, cards: address.cards, columns, counts, shown, total, unjoinedNote: null, noProgram: null, evidence: evidenceOf(portfolio), unread: [] };
}

function programAddressOf(address: BoardAddress): BoardAddress {
  return { ...address, level: "programs", program: null, portfolio: null, member: null, hide: defaultHide("programs") };
}

function boardDraftOf(rows: BoardRows, address: BoardAddress): BoardDraft {
  if (address.level === "orphans") return orphanBoardOf(rows, address);
  const portfolio = portfolioOf(rows, address);
  if (portfolio !== undefined) return portfolioBoardOf(rows, address, portfolio);
  const program = address.level === "epics" ? programRowsOf(rows).find((one) => one.design.id === address.program) : undefined;
  if (program !== undefined) return epicBoardOf(address, program);
  return programBoardOf(rows, address.level === "programs" ? address : programAddressOf(address));
}

function buildTimeOf(iso: string | null): BoardBuildTime | null {
  const date = new Date(iso ?? Number.NaN);
  if (iso === null || Number.isNaN(date.getTime())) return null;
  const day = `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  const clock = [date.getHours(), date.getMinutes()].map((part) => String(part).padStart(2, "0")).join(":");
  return { iso, label: `${day}, ${clock}` };
}

function portfolioNoticeOf(portfolio: PortfolioEntity | undefined, address: BoardAddress): AddressNotice | null {
  if (portfolio === undefined) return { kind: "unknown-portfolio", value: address.portfolio ?? "" };
  if (portfolio.status === "invalid") return { kind: "invalid-portfolio", reason: portfolio.reason ?? "" };
  const { member } = address;
  return member && !hasMember(portfolio, member) ? { kind: "unknown-member", value: member } : null;
}

function addressNoticeOf(rows: BoardRows, address: BoardAddress): AddressNotice | null {
  if (address.level === "portfolio") return portfolioNoticeOf(portfolioOf(rows, address), address);
  const { program } = address;
  if (address.level !== "epics" || !program || rows.programs.some((design) => design.id === program)) return null;
  return { kind: "unknown-program", value: program };
}

export function boardModelOf(rows: BoardRows, address: BoardAddress): BoardModel {
  return { ...boardDraftOf(rows, address), addressNotice: addressNoticeOf(rows, address), builtAt: buildTimeOf(rows.builtAt) };
}

function noMatchOf(model: BoardModel, q: string): string {
  if (model.level === "orphans") return `No slice that belongs to no program matches “${q}”.`;
  return model.subject === null ? `No program, epic, or slice matches “${q}”.` : `No epic or slice of ${model.subject} matches “${q}”.`;
}

export function noMatchSentenceOf(model: BoardModel): string | null {
  const { q } = model.address;
  if (q === "" || model.total === 0 || model.noProgram !== null || model.columns.some((column) => column.count > 0)) return null;
  return noMatchOf(model, q);
}
