import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect } from "vitest";

import { PAGE_DESIGNS, PAGE_INDEX, PAGE_NAME, PAGE_TITLE } from "@/data/testSupport/portfolio/page";
import { installAdrs } from "../App/fixtures";
import { renderAt } from "../App/render";
import { installJsdomStubs } from "../jsdom";

export function usePageFixture(): void {
  beforeAll(installJsdomStubs);
  beforeEach(() => {
    window.INDEX = PAGE_INDEX;
    window.DESIGNS = PAGE_DESIGNS;
    installAdrs();
  });
  afterEach(cleanup);
}

export async function openPage(hash = `#/portfolio/${PAGE_NAME}`): Promise<void> {
  renderAt(hash);
  await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: PAGE_TITLE }), "the page draws the title as its h1").not.toBeNull());
}

export function memberHeading(program: string): HTMLElement {
  const heading = screen.queryAllByRole("heading", { level: 2 }).find((one) => (one.textContent ?? "").includes(program));
  expect(heading, `an h2 for the member ${program}`).toBeTruthy();
  return heading as HTMLElement;
}

export function memberSection(program: string): HTMLElement {
  const heading = memberHeading(program);
  const others = screen.queryAllByRole("heading", { level: 2 }).filter((one) => one !== heading);
  let section: HTMLElement = heading;
  while (section.parentElement && !others.some((one) => section.parentElement?.contains(one))) section = section.parentElement;
  return section;
}

export function rowOf(text: string): HTMLElement {
  const rows = Array.from(document.querySelectorAll("li")).filter((one) => (one.textContent ?? "").includes(text) && one.querySelector("li") === null);
  expect(rows, `one epic row that holds ${text}`).toHaveLength(1);
  return rows[0];
}

export function epicLink(epic: string): HTMLElement {
  const link = screen.queryAllByRole("link").find((one) => one.getAttribute("href") === `#/beta/build/epics/${epic}`);
  expect(link, `a link to the epic page of ${epic}`).toBeTruthy();
  return link as HTMLElement;
}

export function countPattern(state: string, count: number): RegExp {
  return new RegExp(`(\\b${count}\\s*${state}\\b|\\b${state}\\s*:?\\s*${count}\\b)`);
}
