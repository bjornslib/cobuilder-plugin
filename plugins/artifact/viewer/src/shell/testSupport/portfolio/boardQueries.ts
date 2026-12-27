import { screen } from "@testing-library/react";
import { expect } from "vitest";

import { installAdrs } from "../App/fixtures";
import { boardColumn } from "../board/queries";
import { BOARD_DESIGNS, EXPECTED_COLUMNS, FIVE_COLUMN_PORTFOLIO } from "./board";
import type { RecordIndex } from "@/data/types";

export function use(index: RecordIndex): void {
  window.INDEX = index;
  window.DESIGNS = BOARD_DESIGNS;
  installAdrs();
}

export function cardsIn(label: string): HTMLElement[] {
  const region = boardColumn(label);
  expect(region, `the column ${label}`).not.toBeNull();
  const items = Array.from((region as HTMLElement).querySelectorAll<HTMLElement>("li"));
  return items.filter((item) => item.querySelector("li") === null);
}

export function cardOf(label: string, id: string): HTMLElement | undefined {
  const [member, epic] = id.split("/");
  const named = new RegExp(`(^|[^A-Za-z0-9])${epic}($|[^A-Za-z0-9])`);
  return cardsIn(label).find((card) => named.test(card.textContent ?? "") && (card.textContent ?? "").includes(member));
}

export function columnOfEpic(id: string): string {
  return Object.keys(EXPECTED_COLUMNS).find((label) => EXPECTED_COLUMNS[label].includes(id)) as string;
}

export function cardText(id: string): string {
  return cardOf(columnOfEpic(id), id)?.textContent ?? "";
}

export function columnRegions(): HTMLElement[] {
  return screen.queryAllByRole("region", { name: /^\D+ \d+$/ });
}

export const EPIC_IDS = FIVE_COLUMN_PORTFOLIO.epics.map((one) => one.id);
