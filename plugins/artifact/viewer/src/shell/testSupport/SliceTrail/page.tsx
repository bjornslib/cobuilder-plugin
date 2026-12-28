import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect } from "vitest";

import Shell from "../../App";
import { sliceTrailHref } from "../../model/routes";
import { WORK, installRecords } from "./fixtures";
import { installJsdomStubs } from "../jsdom";

/** Register the setup that every build trail test file shares. */
export function useTrailRecords(): void {
  beforeAll(() => {
    installJsdomStubs();
    Element.prototype.scrollIntoView = () => undefined;
  });
  beforeEach(installRecords);
  afterEach(cleanup);
}

export function item(name: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-trail-item="${name}"]`);
  expect(found, `the page holds the ${name} item`).toBeTruthy();
  return found as HTMLElement;
}

export async function openTrail(n: number | string): Promise<void> {
  window.location.hash = sliceTrailHref(WORK, n);
  render(<Shell />);
  await waitFor(() => expect(document.querySelector("[data-trail-item]")).not.toBeNull());
}

export function textOf(name: string): string {
  return item(name).textContent ?? "";
}

