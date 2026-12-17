import type { ReactElement } from "react";

import type { DesignEntity } from "@/data/types";

const CARD_CLASS =
  "flex min-w-0 flex-col gap-1.5 rounded-lg border border-l-2 border-dashed border-line border-l-warn bg-surface px-3 py-2";

function countOf(count: number): string {
  return count === 1 ? "1 design has no stage" : `${count} designs have no stage`;
}

/**
 * The one card for the designs that hold no stage. The drawer draws it above the lanes
 * and the program board draws it above the columns, so no design drops out of view.
 */
export function UnreadStageCard({ designs }: { designs: readonly DesignEntity[] }): ReactElement {
  return (
    <section aria-label="designs with no stage" className={CARD_CLASS}>
      <p className="m-0 font-mono text-[13px] font-bold text-ink">{countOf(designs.length)}</p>
      <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-0.5 p-0 font-mono text-[12.5px] text-ink-mid">
        {designs.map((design) => <li key={design.id}>{design.name}</li>)}
      </ul>
      <p className="m-0 font-serif text-[13px] text-ink-dim">The tracker could not be read, so these designs show no stage.</p>
    </section>
  );
}
