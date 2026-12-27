import { expect } from "vitest";

import { boardColumn } from "../board/queries";

export interface GroupRead {
  head: string;
  titles: string[];
}

function regionOf(label: string): HTMLElement {
  const region = boardColumn(label);
  expect(region, `the column ${label}`).not.toBeNull();
  return region as HTMLElement;
}

/** The items of a column that hold a list of slice items. */
export function groupsIn(label: string): HTMLElement[] {
  const items = Array.from(regionOf(label).querySelectorAll<HTMLElement>("li"));
  return items.filter((item) => item.querySelector("li") !== null);
}

/** The slice items of a column: the items that hold no other item. */
export function sliceItemsIn(label: string): HTMLElement[] {
  return Array.from(regionOf(label).querySelectorAll<HTMLElement>("li")).filter((item) => item.querySelector("li") === null);
}

/** The text of a group outside its slice list: the group head. */
export function headTextOf(group: HTMLElement): string {
  return Array.from(group.children).filter((child) => child.tagName !== "UL").map((child) => child.textContent ?? "").join(" ");
}

export function readGroups(label: string): GroupRead[] {
  return groupsIn(label).map((group) => ({
    head: headTextOf(group),
    titles: Array.from(group.querySelectorAll("li")).map((item) => item.textContent ?? ""),
  }));
}

/** True when the head text holds the epic id as a whole token: E1 does not match E10. */
export function namesEpic(text: string, epic: string): boolean {
  return new RegExp(`${epic}(?![0-9])`).test(text);
}
