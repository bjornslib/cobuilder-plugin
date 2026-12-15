import type { PortfolioEntity, PortfolioEpic, PortfolioSlice } from "@/data/types/portfolio";

import { routeHref } from "../model";
import type { BoardAddress } from "./address";
import { emptyReasonOf, textMatches, type EmptyCause } from "./search";
import type { BoardCard, BoardColumn, PortfolioBoardCard, PortfolioEpicCardModel, PortfolioSliceGroupModel } from "./shape";
import { PORTFOLIO_COLUMNS, portfolioColumnOf, portfolioSliceColumnOf, type PortfolioColumn, type PortfolioColumnKey } from "./status";

const NONE_OF: Record<PortfolioColumnKey, string> = {
  planned: "No epic is planned.",
  in_progress: "No epic is in progress.",
  done: "No epic is done.",
  unknown: "No epic is unknown.",
  cut: "No epic is cut.",
};

const SLICE_NONE_OF: Record<PortfolioColumnKey, string> = {
  planned: "No slice is planned.",
  in_progress: "No slice is in progress.",
  done: "No slice is done.",
  unknown: "No slice is unknown.",
  cut: "No slice is cut.",
};

function causeOf(key: PortfolioColumnKey): EmptyCause {
  return { unit: "epic", none: NONE_OF[key] };
}

function sliceCauseOf(key: PortfolioColumnKey): EmptyCause {
  return { unit: "slice", none: SLICE_NONE_OF[key] };
}

/** The repair command of each slice that has drift, by slice id. */
function repairsOf(entity: PortfolioEntity, slices: PortfolioSlice[]): Record<string, string> {
  const held = new Set(slices.map((slice) => slice.id));
  return Object.fromEntries(entity.drift.filter((line) => held.has(line.id)).map((line) => [line.id, line.repair]));
}

/** True when the portfolio names the program as a member. */
export function hasMember(entity: PortfolioEntity, member: string | null | undefined): boolean {
  return Boolean(member) && entity.members.some((one) => one.program === member);
}

/** The entity narrowed to one member. A member that the portfolio lacks narrows nothing. */
export function memberScopeOf(entity: PortfolioEntity, member: string | null | undefined): PortfolioEntity {
  if (!hasMember(entity, member)) return entity;
  return {
    ...entity,
    epics: entity.epics.filter((epic) => epic.member === member),
    slices: entity.slices.filter((slice) => slice.member === member),
  };
}

function epicCardOf(epic: PortfolioEpic, entity: PortfolioEntity, designIds: ReadonlySet<string>): PortfolioEpicCardModel {
  const [owner, epicId] = epic.id.split("/");
  const slices = entity.slices.filter((slice) => slice.member === epic.member && [epic.id, epicId].includes(slice.epic));
  return {
    epic, member: epic.member, slices,
    statusWord: epic.state, marks: epic.marks,
    repairs: repairsOf(entity, slices),
    href: designIds.has(owner) ? routeHref(owner, "build", `epics/${epicId}`) : null,
  };
}

/** Epic id, member, and slice titles. The epic carries no title of its own. */
function cardMatches(card: PortfolioEpicCardModel, q: string): boolean {
  return [card.epic.id, card.member, ...card.slices.map((slice) => slice.title)].some((text) => textMatches(text, q));
}

/** The cards in portfolio order, then epic order. */
export function portfolioCardsOf(entity: PortfolioEntity, designIds: ReadonlySet<string>): PortfolioEpicCardModel[] {
  return entity.epics.map((epic) => epicCardOf(epic, entity, designIds));
}

/** The one cast: a column holds the cards of its level as `BoardCard`. */
function asBoardCards(cards: PortfolioBoardCard[]): BoardCard[] {
  return cards as unknown as BoardCard[];
}

/** The model of a portfolio card, or null for a card of another level. */
export function portfolioCardOf(card: BoardCard): PortfolioEpicCardModel | null {
  const held = card as BoardCard | PortfolioBoardCard;
  return held.kind === "portfolio-epic" ? held.card : null;
}

/** The slice group of a scoped board column, or null for a card of another kind. */
export function portfolioSliceGroupOf(card: BoardCard): PortfolioSliceGroupModel | null {
  const held = card as BoardCard | PortfolioBoardCard;
  return held.kind === "slice-group" && "member" in held.group ? held.group : null;
}

/** Always five columns, in order, so an empty Unknown or Cut column still shows. */
export function portfolioColumns(entity: PortfolioEntity, address: BoardAddress, designIds: ReadonlySet<string>): BoardColumn[] {
  const all = portfolioCardsOf(entity, designIds);
  return PORTFOLIO_COLUMNS.map((column) => {
    const before = all.filter((card) => portfolioColumnOf(card.statusWord) === column.key);
    const held = before.filter((card) => cardMatches(card, address.q));
    const hidden = address.hide.includes(column.key);
    const emptyReason = emptyReasonOf({ shown: held.length, before: before.length, hidden }, causeOf(column.key), address.q);
    const cards = asBoardCards(held.map((card): PortfolioBoardCard => ({ kind: "portfolio-epic", card })));
    return { ...column, kind: "status", count: held.length, hidden, emptyReason, cards };
  });
}

const bareEpicOf = (epic: string): string => epic.split("/").pop() ?? epic;
const groupKeyOf = (slice: PortfolioSlice): string => `${slice.member}/${bareEpicOf(slice.epic)}`;

/** Member, epic id, and slice title. */
function sliceMatches(slice: PortfolioSlice, q: string): boolean {
  return [slice.title, slice.member, bareEpicOf(slice.epic)].some((text) => textMatches(text, q));
}

/** The group keys in portfolio order, then epic order. A slice of an epic that the entity lacks adds its key last. */
function groupOrderOf(entity: PortfolioEntity): string[] {
  const keys = [...entity.epics.map((epic) => epic.id), ...entity.slices.map(groupKeyOf)];
  return keys.filter((key, at) => keys.indexOf(key) === at);
}

interface SliceSource {
  entity: PortfolioEntity;
  address: BoardAddress;
  order: string[];
  designIds: ReadonlySet<string>;
}

function groupsOf(slices: PortfolioSlice[], source: SliceSource): PortfolioSliceGroupModel[] {
  const { entity, order, designIds } = source;
  return order.flatMap((key) => {
    const held = slices.filter((slice) => groupKeyOf(slice) === key).sort((a, b) => a.n - b.n);
    if (held.length === 0) return [];
    const [member, epicId] = key.split("/");
    return [{ key, member, epicId, href: designIds.has(member) ? routeHref(member, "build", `epics/${epicId}`) : null, slices: held, repairs: repairsOf(entity, held) }];
  });
}

function sliceColumnOf(column: PortfolioColumn, source: SliceSource): BoardColumn {
  const { entity, address } = source;
  const before = entity.slices.filter((slice) => portfolioSliceColumnOf(slice.state, slice.marks) === column.key);
  const held = before.filter((slice) => sliceMatches(slice, address.q));
  const hidden = address.hide.includes(column.key);
  const emptyReason = emptyReasonOf({ shown: held.length, before: before.length, hidden }, sliceCauseOf(column.key), address.q);
  const groups = groupsOf(held, source).map((group): PortfolioBoardCard => ({ kind: "slice-group", group }));
  return { ...column, kind: "status", count: held.length, hidden, emptyReason, cards: asBoardCards(groups) };
}

/** Always five columns. Each holds the slices of its state in groups, one group for each epic. */
export function portfolioSliceColumns(
  entity: PortfolioEntity,
  address: BoardAddress,
  designIds: ReadonlySet<string> = new Set(),
): BoardColumn[] {
  const source = { entity, address, order: groupOrderOf(entity), designIds };
  return PORTFOLIO_COLUMNS.map((column) => sliceColumnOf(column, source));
}
