import golden from "@/data/testSupport/portfolio/invalidEntity.json";
import type { RecordIndex } from "@/data/types";
import type { PortfolioEntity } from "@/data/types/portfolio";

import { AWAMS, AWAMS_INDEX } from "./awams";

/** The index entity of an invalid portfolio file, as the Python test writes it from the real fold. */
export const FOLD_INVALID = golden as unknown as PortfolioEntity;
export const FOLD_INVALID_NAME = "legacy-sn";

/** The AWAMS index with the invalid entity beside the valid one, as one build writes them. */
export const MIXED_INDEX: RecordIndex = {
  ...AWAMS_INDEX,
  entities: { ...AWAMS_INDEX.entities, portfolio: [AWAMS, FOLD_INVALID] } as unknown as RecordIndex["entities"],
};
