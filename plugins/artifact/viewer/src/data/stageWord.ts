import type { DesignEntity } from "./types";

/** The words a reader sees for a design whose stage the index build could not read. */
export const UNREAD_WORD = "stage unread";
export const UNREAD_GLOSS = "The tracker could not be read, so this design has no stage.";

/** The stage of a design as text. A null stage reads as `UNREAD_WORD`, never as "null". */
export function stageWord(design: Pick<DesignEntity, "stage">): string {
  return design.stage ?? UNREAD_WORD;
}
