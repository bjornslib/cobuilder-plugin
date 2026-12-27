/**
 * Slice N17, review fixes: the build trail names its rubric once, notes an index that
 * is older than schema 1.6, and keeps its small labels off the faint ink. A label that
 * reads below 4.5 to 1 fails WCAG AA, so the ink tokens themselves are checked too.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { cleanup } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { INDEX, NOT_RECORDED, PLAIN_MARKER, PLAIN_TITLE } from "./testSupport/SliceTrail/fixtures";
import { openTrail, textOf, useTrailRecords } from "./testSupport/SliceTrail/page";

useTrailRecords();

async function closedRubricNamesItselfOnce() {
  await openTrail(1);
  expect(textOf("rubric")).not.toContain("Rubric title 1");
  cleanup();
  await openTrail(3);
  const text = textOf("rubric");
  expect(text).toContain(PLAIN_TITLE);
  expect(text).toContain(PLAIN_MARKER);
}

async function oldIndexGivesAFixNote() {
  const { slice_hours: _dropped, ...entities } = INDEX.entities;
  window.INDEX = { ...INDEX, entities } as typeof INDEX;
  await openTrail(1);
  expect(document.body.textContent).toContain("older than schema 1.6");
  expect(document.body.textContent).toContain("shared/build_index.py");
  expect(textOf("hours")).toContain(`Human hours: ${NOT_RECORDED}`);
}

async function currentIndexGivesNoFixNote() {
  await openTrail(1);
  expect(document.body.textContent).not.toContain("older than schema");
}

const css = readFileSync(join(import.meta.dirname, "..", "index.css"), "utf8");

const SMALL_LABELS = 'th[scope="col"], [data-trail-item="design"] span.uppercase';

async function smallLabelsAreNotFaint() {
  await openTrail(1);
  const labels = Array.from(document.querySelectorAll<HTMLElement>(SMALL_LABELS));
  expect(labels.length).toBeGreaterThanOrEqual(4);
  for (const label of labels) expect(label.className, label.textContent ?? "").not.toContain("ink-faint");
}

function channel(hex: string, at: number): number {
  const value = parseInt(hex.slice(at, at + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

function tokenIn(block: string, name: string): string {
  const found = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block);
  expect(found, `the block holds --${name}`).toBeTruthy();
  return (found as RegExpExecArray)[1];
}

function inkDimClearsTheLabelBackground() {
  const dark = css.indexOf('[data-theme="dark"] {');
  const themes = [css.slice(0, dark), css.slice(dark)];
  for (const block of themes) {
    expect(contrast(tokenIn(block, "ink-dim"), tokenIn(block, "surface"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokenIn(block, "ink-mid"), tokenIn(block, "ground"))).toBeGreaterThanOrEqual(4.5);
  }
}

async function jumpLinksUseTheMidInk() {
  await openTrail(1);
  const links = document.querySelectorAll<HTMLElement>('nav[aria-label="Sections on this page"] a');
  expect(links.length).toBeGreaterThanOrEqual(5);
  for (const link of Array.from(links)) expect(link.className, link.textContent ?? "").toContain("text-ink-mid");
}

describe("the small labels of the build trail", () => {
  it("use a colour that is not the faint ink", smallLabelsAreNotFaint);
  it("read at 4.5 to 1 or more in both themes", inkDimClearsTheLabelBackground);
  it("keep the section links on the mid ink, which clears the ground", jumpLinksUseTheMidInk);
});


describe("the build trail names its rubric once", () => {
  it("shows the title only when the body has no heading", closedRubricNamesItselfOnce);
});

describe("the build trail on an index older than schema 1.6", () => {
  it("notes the stale index that has no slice hours key", oldIndexGivesAFixNote);
  it("gives no stale note for an index that has the key", currentIndexGivesNoFixNote);
});
