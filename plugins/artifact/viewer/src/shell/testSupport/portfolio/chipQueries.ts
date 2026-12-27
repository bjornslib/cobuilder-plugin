import { expect } from "vitest";

import { cardOf } from "./boardQueries";
import { sliceItemsIn } from "./sliceQueries";
import { EXPECTED_EPIC_COLUMNS } from "./chips";

function ownText(node: Element): string {
  return Array.from(node.childNodes)
    .filter((child) => child.nodeType === Node.TEXT_NODE)
    .map((child) => child.textContent ?? "")
    .join("")
    .trim();
}

export function chipsIn(holder: HTMLElement, mark: string): HTMLElement[] {
  return Array.from(holder.querySelectorAll<HTMLElement>("*")).filter((node) => ownText(node) === mark);
}

export function markTextsIn(holder: HTMLElement, marks: string[]): string[] {
  return marks.filter((mark) => chipsIn(holder, mark).length > 0);
}

export function epicCard(id: string): HTMLElement {
  const label = Object.keys(EXPECTED_EPIC_COLUMNS).find((one) => EXPECTED_EPIC_COLUMNS[one].includes(id)) as string;
  const card = cardOf(label, id);
  expect(card, `the card of ${id}`).toBeDefined();
  return card as HTMLElement;
}

export function sliceItem(label: string, title: string): HTMLElement {
  const item = sliceItemsIn(label).find((one) => (one.textContent ?? "").includes(title));
  expect(item, `the slice ${title} in ${label}`).toBeDefined();
  return item as HTMLElement;
}

export function chipHolding(holder: HTMLElement, mark: string, command: string): HTMLElement | null {
  const code = Array.from(holder.querySelectorAll("code")).find((one) => (one.textContent ?? "").trim() === command);
  if (code === undefined) return null;
  let node: HTMLElement | null = code.parentElement;
  while (node && node !== holder && !(node.textContent ?? "").includes(mark)) node = node.parentElement;
  return node === holder ? null : node;
}
