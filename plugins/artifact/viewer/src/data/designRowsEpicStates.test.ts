import { describe, expect, it } from "vitest";

import { designRowsOf } from "./bundle";
import type { RecordIndex } from "./types";

const epicOf = (n: number) => ({ id: `d1/E${n}`, design: "d1", epic_id: `E${n}`, state: "open", pr: null });

const EPIC_STATE_OF = {
  "d1/E1": "cut",
  "d1/E2": "merged by pull request",
  "d1/E3": "validated",
  "d1/E4": "planned",
};

const JOINS = {
  adr_to_pull_request: {},
  epic_to_pull_request: {},
  epic_status: EPIC_STATE_OF,
  slice_to_epic: {},
  slice_to_epic_unresolved: {},
  context_verifies_district: {},
  district_uncovered: [],
  adr_to_context: {},
  adr_to_district: {},
  feature_gates: {},
};

const INDEX = {
  schema_version: "1.7",
  sources: { git_head: "", trees: {} },
  entities: {
    design: [{ id: "d1", name: "d1", outcome: "o", stage: "review" }],
    epic: [1, 2, 3, 4].map(epicOf),
    slice: [],
  },
  joins: JOINS,
} as unknown as RecordIndex;

describe("the epic count of the design card reads the epic states of the portfolio report", () => {
  it("counts an epic that is cut and an epic that is merged by pull request as done", () => {
    expect(designRowsOf(INDEX)[0].done).toBe(2);
  });
});
