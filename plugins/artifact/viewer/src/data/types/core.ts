export type DesignStage =
  | "backlog"
  | "decided"
  | "approved"
  | "review"
  | "implemented"
  | "superseded";

export type EpicState =
  | "unstarted"
  | "planned"
  | "open"
  | "completed"
  | "merged"
  | "superseded"
  | "in progress"
  | "validated"
  | "integrated"
  | "unknown"
  | "cut"
  | "merged by pull request";

export interface DesignEntity {
  id: string;
  name: string;
  outcome: string;
  stage: DesignStage | string | null;
}

export interface EpicEntity {
  id: string;
  design: string;
  epic_id: string;
  branch: string | null;
  pr: number | null;
  state: string;
  note: string | null;
  design_doc?: string | null;
  /** The tracker record's title. Null when the tracker holds none. Absent in an older index. */
  title?: string | null;
}

export interface SliceEntity {
  id: string;
  feature: string;
  n: number;
  title: string;
  ends_with: string;
  score: string | null;
  attempts: number;
  state: string;
}

export interface AdrEntity {
  id: string;
  title: string;
  state: string;
}

/**
 * One pull request, as the index's `pull_request` entity holds it. The index projects
 * each one from an entry of `data/story.json`'s timeline, so `state` is the story
 * entry's own `status`: `open` or `merged` today. It is a plain string, not a union,
 * because the value travels from a hand-editable authored file and a union would refuse
 * a status nobody has thought of yet.
 *
 * `commit` is the head commit on an open pull request and the merge commit on a merged
 * one. `commit` and `date` are `| null` because `build_index.py` projects them from an
 * authored entry that need not carry either one.
 */
export interface PullRequest {
  id: number;
  title: string;
  state: string;
  commit: string | null;
  date: string | null;
}

/**
 * The brand that keeps an open pull request apart from a merged one, at the type level.
 * ADR-0027 fixes the shape: `OpenPullRequest` extends `PullRequest`. The extension is an
 * intersection rather than a copy, so a field renamed on `PullRequest` and not on
 * `OpenPullRequest` reaches the type checker as
 * `Exclude<keyof PullRequest, keyof OpenPullRequest>`, which names the field. A copy
 * would compile clean on both sides and drift in silence.
 *
 * The brand is a symbol, not a data field, so the extension adds nothing a reader could
 * mistake for a record. The multi-pull-request mode that consumes this type defers with
 * E11; the type is declared here so both modes start from one shape.
 */
declare const OPEN_PULL_REQUEST: unique symbol;

export type OpenPullRequest = PullRequest & { readonly [OPEN_PULL_REQUEST]: "open" };
