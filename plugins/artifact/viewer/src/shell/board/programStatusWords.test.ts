import { describe, expect, it } from "vitest";

import { boardRowsOf } from "@/data/board";
import type { EpicEntity, RecordIndex } from "@/data/types";

import { EMPTY_ENTITIES, EMPTY_JOINS } from "../testSupport/emptyIndex";
import type { BoardAddress } from "./address";
import { epicColumns } from "./epicBoard";
import { programCardOf, programRowsOf } from "./programBoard";
import { epicColumnOf, epicStatusWord } from "./status";

/**
 * The eight epic states that `build_index.py` writes into `joins.epic_status` for a counted epic.
 * The list sits in `contracts.md` (the seven slice states, and `merged by pull request`).
 * `tests/test_portfolio_epic_status_words.py` reads this file and needs each word below in quotes.
 */
const EPIC_STATES: Record<string, "planned" | "in_progress" | "done"> = {
  "planned": "planned",
  "in progress": "in_progress",
  "validated": "in_progress",
  "integrated": "in_progress",
  "unknown": "in_progress",
  "merged": "done",
  "merged by pull request": "done",
  "cut": "done",
};

const WORDS = Object.keys(EPIC_STATES);

const epicOf = (word: string, n: number): EpicEntity => ({
  id: `demo/E${n}`,
  design: "demo",
  epic_id: `E${n}`,
  branch: null,
  pr: null,
  state: "open",
  note: null,
  title: word,
});

const statusOf = (word: string, n: number): [string, string] => [`demo/E${n}`, word];

const INDEX: RecordIndex = {
  schema_version: "1.7",
  sources: { git_head: "0123456789abcdef", trees: {} },
  entities: {
    ...EMPTY_ENTITIES,
    design: [{ id: "demo", name: "demo", outcome: "The outcome of demo.", stage: "approved" }],
    epic: WORDS.map((word, n) => epicOf(word, n + 1)),
  },
  joins: { ...EMPTY_JOINS, epic_status: Object.fromEntries(WORDS.map((word, n) => statusOf(word, n + 1))) },
};

const ADDRESS: BoardAddress = { level: "epics", program: "demo", q: "", order: "name", cards: "epics", hide: [] };

function mapsEachWordToOneOfThreeColumns() {
  for (const word of WORDS) {
    expect(epicColumnOf(word), `${word} goes to ${EPIC_STATES[word]}`).toBe(EPIC_STATES[word]);
  }
}

function keepsTheRawWordOnTheCard() {
  for (const word of WORDS) {
    expect(epicStatusWord(word), `the card keeps the raw word ${word}`).toBe(word);
  }
}

function placesEachEpicCardInItsColumn() {
  const rows = boardRowsOf(INDEX);
  const program = programRowsOf(rows)[0];
  const matched = new Set(program.epics.map((epic) => epic.id));
  const columns = epicColumns(program, matched, ADDRESS);
  for (const column of columns) {
    const held = column.cards.map((card) => (card.kind === "epic" ? card.card.statusWord : card.kind)).sort();
    const expected = WORDS.filter((word) => EPIC_STATES[word] === column.key).sort();
    expect(held, `the cards of the column ${column.key}`).toEqual(expected);
  }
}

function countsEachEpicOnTheProgramCard() {
  const card = programCardOf(programRowsOf(boardRowsOf(INDEX))[0]);
  const expected = { planned: 1, inProgress: 4, done: 3 };
  expect(card.counts).toEqual(expected);
}

describe("the program board reads the epic states of the portfolio report", () => {
  it("maps each of the eight words to one of the three columns", mapsEachWordToOneOfThreeColumns);
  it("keeps the raw word on the card", keepsTheRawWordOnTheCard);
  it("places the card of each epic in the column of its word", placesEachEpicCardInItsColumn);
  it("counts each epic in one of the three counts of the program card", countsEachEpicOnTheProgramCard);
});
