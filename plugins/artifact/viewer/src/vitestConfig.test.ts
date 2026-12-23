/**
 * The runner's timeout. A full run starts many jsdom files at once, and the 5 s default
 * failed a test that only waited for a worker (12 timeouts in one run, 1 in another).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const config = readFileSync(join(__dirname, "..", "vitest.config.ts"), "utf8");

describe("the Vitest config", () => {
  it("gives each test more time than the 5 s default", () => {
    const found = /testTimeout:\s*(\d+)/.exec(config);
    expect(found, "the config sets testTimeout").toBeTruthy();
    expect(Number((found as RegExpExecArray)[1])).toBeGreaterThanOrEqual(15000);
  });
});
