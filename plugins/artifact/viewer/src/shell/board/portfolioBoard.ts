import type { PortfolioEntity, PortfolioEpic } from "@/data/types/portfolio";

import { routeHref } from "../model";
import type { BoardAddress } from "./address";
import { emptyReasonOf, textMatches, type EmptyCause } from "./search";
import type { BoardCard, BoardColumn, PortfolioBoardCard, PortfolioEpicCardModel } from "./shape";
import { PORTFOLIO_COLUMNS, portfolioColumnOf, type PortfolioColumnKey } from "./status";

const NONE_OF: Record<PortfolioColumnKey, string> = {
  planned: "No epic is planned.",
  in_progress: "No epic is in progress.",
  done: "No epic is done.",
  unknown: "No epic is unknown.",
  cut: "No epic is cut.",
};

function causeOf(key: PortfolioColumnKey): EmptyCause {
  return { unit: "epic", none: NONE_OF[key] };
}

function epicCardOf(epic: PortfolioEpic, entity: PortfolioEntity, designIds: ReadonlySet<string>): PortfolioEpicCardModel {
  const [owner, epicId] = epic.id.split("/");
  const slices = entity.slices.filter((slice) => slice.member === epic.member && [epic.id, epicId].includes(slice.epic));
  return {
    epic,
    member: epic.member,
    slices,
    statusWord: epic.state,
    marks: epic.marks,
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
