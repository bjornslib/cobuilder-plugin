import { cleanup } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { installAdrs } from "../testSupport/App/fixtures";
import { found, openBoardAt, typeInFind } from "../testSupport/board/queries";
import { installJsdomStubs } from "../testSupport/jsdom";
import { BOARD_UNREAD_DESIGNS, BOARD_UNREAD_INDEX, UNREAD_NAMES } from "../testSupport/unread/fixtures";
import { namesIn, unreadCard, unreadCards } from "../testSupport/unread/queries";

beforeAll(installJsdomStubs);

afterEach(cleanup);

beforeEach(() => {
  window.INDEX = BOARD_UNREAD_INDEX;
  window.DESIGNS = BOARD_UNREAD_DESIGNS;
  installAdrs();
});

async function listsEveryUnreadDesignWithNoFindText() {
  await openBoardAt("#/board");
  const card = await found(() => unreadCard(), "the card");
  expect(namesIn(card)).toEqual([...UNREAD_NAMES]);
}

async function listsOnlyTheMatchingDesignsFromTheAddress() {
  await openBoardAt("#/board?q=unread-alpha");
  const card = await found(() => unreadCard(), "the card");
  expect(namesIn(card)).toEqual(["unread-alpha"]);
}

async function narrowsTheListWhenTheReaderTypes() {
  await openBoardAt("#/board");
  await found(() => unreadCard(), "the card");
  await typeInFind(["unread-beta"]);
  await found(() => {
    const card = unreadCard();
    return card !== null && namesIn(card).length === 1 ? card : null;
  }, "the card lists one design");
  expect(namesIn(unreadCard() as HTMLElement)).toEqual(["unread-beta"]);
}

async function drawsNoCardWhenNoUnreadDesignMatches() {
  await openBoardAt("#/board?q=gamma");
  expect(unreadCards(), "no card when the find text matches no unread design").toHaveLength(0);
}

describe("the unread card on the program board follows the Find field", () => {
  it("lists every unread design when the Find field is empty", listsEveryUnreadDesignWithNoFindText);
  it("lists only the unread designs that match the q of the address", listsOnlyTheMatchingDesignsFromTheAddress);
  it("narrows the list when the reader types in the Find field", narrowsTheListWhenTheReaderTypes);
  it("draws no card when no unread design matches", drawsNoCardWhenNoUnreadDesignMatches);
});
