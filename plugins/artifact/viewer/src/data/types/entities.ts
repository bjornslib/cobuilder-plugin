import type { AdrEntity, DesignEntity, EpicEntity, PullRequest, SliceEntity } from "./core";
import type { PortfolioEntity } from "./portfolio";

export interface ContextEntity {
  id: string;
  name: string;
  path: string;
  verifies: string[];
}

export interface DistrictEntity {
  id: string;
  label: string;
  paths: string[];
}

export interface BoundaryRuleEntity {
  id: string;
  context: string;
  kind: string;
  detail: Record<string, unknown>;
}

export interface PublicationEntity {
  id: string;
  pull_request: number;
  artifact_url: string;
  published_at: string;
}

export interface ProgramDesignEntity {
  id: string;
  feature_slug: string;
  gate: number;
  title: string;
  body_md: string;
  approved_date?: string | null;
  source_path?: string;
}

export interface EpicDesignEntity {
  id: string;
  epic_id: string;
  feature_slug: string;
  title: string;
  body_md: string;
}

/**
 * One plan's Gate 2b interaction design, projected from
 * `docs/plans/<slug>/interaction-design.md`. The shell reads only `feature_slug`: it is
 * the only evidence the index carries that a plan directory exists for a work whose plan
 * holds no gate record and no epic design.
 */
export interface InteractionDesignEntity {
  feature_slug: string;
  gate: string;
  title: string;
  state: string;
  source_path: string;
  body_md: string;
}

/**
 * One slice's blind acceptance rubric, projected from `.cobuilder/rubrics/<slug>/slice-N.md`.
 * The id is `<slug>/<n>`, the same string a slice entity carries, so a work joins the two
 * by a plain id lookup and no new join key exists. `body_md` is the whole file text,
 * because the rubric is one authored document with no fields worth taking apart.
 */
export interface RubricEntity {
  id: string;
  feature_slug: string;
  n: number;
  title: string;
  body_md: string;
  source_path: string;
}

export interface HoursRow {
  kind: string;
  text: string;
  hours: number | null;
}

/**
 * The Hours table of one slice report. The human rows and the AI rows stay apart, and
 * a total is null when the slice has no row of that kind or a row has no figure.
 */
export interface SliceHoursEntity {
  id: string;
  feature_slug: string;
  n: number;
  source_path: string;
  human: HoursRow[];
  ai: HoursRow[];
  human_total: number | null;
  ai_total: number | null;
}

export interface Entities {
  adr: AdrEntity[];
  design: DesignEntity[];
  epic: EpicEntity[];
  context: ContextEntity[];
  district: DistrictEntity[];
  boundary_rule: BoundaryRuleEntity[];
  pull_request: PullRequest[];
  slice: SliceEntity[];
  publication: PublicationEntity[];
  /** Gate 1 and Gate 2 documents. They carry the program design's field set. */
  product_doc?: ProgramDesignEntity[];
  architecture_doc?: ProgramDesignEntity[];
  program_design: ProgramDesignEntity[];
  epic_design: EpicDesignEntity[];
  interaction_design: InteractionDesignEntity[];
  /** Optional like `product_doc`: a bundle built before the kind existed has no `rubric` key and must keep loading. */
  rubric?: RubricEntity[];
  /** Optional: a bundle built before schema 1.6 has no `slice_hours` key and must keep loading. */
  slice_hours?: SliceHoursEntity[];
  /** Optional: an index built before schema 1.7 has no `portfolio` key and must keep loading. */
  portfolio?: PortfolioEntity[];
}
