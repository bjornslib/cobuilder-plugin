import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect } from "vitest";

import { DRIFT_DESIGNS, DRIFT_INDEX } from "@/data/testSupport/portfolio/drift";
import { installAdrs } from "../App/fixtures";
import { renderAt } from "../App/render";
import { installJsdomStubs } from "../jsdom";

export function useDriftFixture(): void {
  beforeAll(installJsdomStubs);
  beforeEach(() => {
    window.INDEX = DRIFT_INDEX;
    window.DESIGNS = DRIFT_DESIGNS;
    installAdrs();
  });
  afterEach(cleanup);
}

export async function openDrift(name: string, title: string): Promise<void> {
  renderAt(`#/portfolio/${name}`);
  await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: title }), "the page draws the title as its h1").not.toBeNull());
}

function h1(): HTMLElement {
  const heading = screen.queryByRole("heading", { level: 1 });
  expect(heading, "the h1 of the page").not.toBeNull();
  return heading as HTMLElement;
}

/** The smallest element that holds every text, and does not hold the page title. */
export function holderOf(texts: string[], without: string[] = []): HTMLElement {
  const title = h1();
  const holds = (node: Element) => texts.every((text) => (node.textContent ?? "").includes(text)) && !without.some((text) => (node.textContent ?? "").includes(text));
  const found = Array.from(document.body.querySelectorAll("*")).filter((node) => holds(node) && !node.contains(title) && !Array.from(node.children).some(holds));
  expect(found.length, `one element that holds ${texts.join(" and ")}, and not the whole page`).toBeGreaterThan(0);
  return found[0] as HTMLElement;
}

/** The element of a labelled group, found from the label up to the first holder of the texts. */
export function groupOf(label: RegExp, texts: string[]): HTMLElement {
  const title = h1();
  const labels = Array.from(document.body.querySelectorAll("*")).filter((node) => node.children.length === 0 && label.test((node.textContent ?? "").trim()));
  expect(labels.length, `a label that matches ${label}`).toBeGreaterThan(0);
  let node: HTMLElement | null = labels[0] as HTMLElement;
  while (node && !texts.every((text) => (node?.textContent ?? "").includes(text))) node = node.parentElement;
  expect(node, `a group under the label ${label} that holds ${texts.join(", ")}`).not.toBeNull();
  expect((node as HTMLElement).contains(title), "the group is smaller than the whole page").toBe(false);
  return node as HTMLElement;
}
