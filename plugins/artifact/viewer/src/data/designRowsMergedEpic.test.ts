import { describe, expect, it } from "vitest";

import { EMPTY_ENTITIES, EMPTY_JOINS } from "../shell/testSupport/emptyIndex";
import { designRowsOf } from "./bundle";
import type { EpicEntity, RecordIndex } from "./types";

const WORDS = ["merged", "merged by pull request", "cut", "integrated"];

const epicOf = (word: string, n: number): EpicEntity => ({ id: `d1/E${n}`, design: "d1", epic_id: `E${n}`, branch: null, pr: null, state: "open", note: null, title: word });

const INDEX: RecordIndex = {
  schema_version: "1.7",
  sources: { git_head: "", trees: {} },
  entities: { ...EMPTY_ENTITIES, design: [{ id: "d1", name: "d1", outcome: "o", stage: "review" }], epic: WORDS.map(epicOf) },
  joins: { ...EMPTY_JOINS, epic_status: Object.fromEntries(WORDS.map((word, n) => [`d1/E${n}`, word])) },
};

function countsMergedCutAndMergedByPullRequestAsDone() {
  expect(designRowsOf(INDEX)[0].done).toBe(3);
}

describe("the epic count of the design card reads the word merged", () => {
  it("counts merged, merged by pull request, and cut as done, and integrated as open", countsMergedCutAndMergedByPullRequestAsDone);
});
