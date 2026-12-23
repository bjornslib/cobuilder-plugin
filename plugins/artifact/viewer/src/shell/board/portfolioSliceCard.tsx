import type { PortfolioSlice } from "@/data/types/portfolio";
import { cn } from "@/lib/utils";

import { MarkChips } from "./markChips";
import type { PortfolioSliceGroupModel } from "./shape";
import { portfolioSliceColumnOf, type PortfolioColumnKey } from "./status";

const TAG_CLASS = "rounded border border-line bg-surface-2 px-1.5 py-px font-mono text-[10.5px] text-ink-mid";
const GROUP_HEAD_CLASS = "m-0 flex items-baseline gap-1.5 px-0.5 font-mono text-[10.5px] font-bold tracking-[0.04em] text-ink-dim";
const GROUP_LINK_CLASS = cn(
  "transition-colors duration-[var(--motion-hover)] ease-[var(--ease)] min-w-0 truncate text-ink underline decoration-line underline-offset-[3px] hover:text-accent-deep hover:decoration-primary",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
);
const ROW_CLASS = cn(
  "flex flex-col gap-1 rounded px-1.5 py-1 text-left",
  "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
);
const LINKED_CLASS = "transition-colors duration-[var(--motion-hover)] ease-[var(--ease)] hover:bg-surface-3 active:bg-surface-3";
const CARD_CLASS = "rounded-lg border border-l-[3px] border-line-soft bg-surface";
const NUMBER_CLASS = "shrink-0 font-mono text-[10.5px] font-bold text-ink-dim";
const TITLE_CLASS = "min-w-0 truncate font-mono text-[11.5px] text-ink";

const SLICE_RULE: Record<PortfolioColumnKey, string> = {
  planned: "border-l-ink-faint",
  in_progress: "border-l-warn",
  done: "border-l-good",
  unknown: "border-l-ink-faint",
  cut: "border-l-line",
};

export const SLICE_PIP: Record<PortfolioColumnKey, string> = {
  planned: "size-2 rounded-sm border border-dashed border-ink-faint",
  in_progress: "size-2 rounded-sm border border-warn bg-warn",
  done: "size-2 rounded-sm border border-good bg-good",
  unknown: "size-2 rounded-sm border border-dashed border-ink-faint",
  cut: "size-2 rounded-sm border border-line",
};

function SliceState({ slice, repair }: { slice: PortfolioSlice; repair: string | null }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-ink-dim">
      <span>{slice.state}</span>
      <MarkChips marks={slice.marks} id={slice.id} repair={repair} />
    </span>
  );
}

function SliceFace({ slice, repair }: { slice: PortfolioSlice; repair: string | null }) {
  return (
    <>
      <span className="flex items-baseline gap-1.5">
        <span className={NUMBER_CLASS}>#{slice.n}</span>
        <span className={TITLE_CLASS}>{slice.title}</span>
      </span>
      <SliceState slice={slice} repair={repair} />
    </>
  );
}

function SliceLink({ slice, epicHref, repair }: { slice: PortfolioSlice; epicHref: string | null; repair: string | null }) {
  if (epicHref === null) return <span className={cn(ROW_CLASS, "block")}><SliceFace slice={slice} repair={repair} /></span>;
  return <a href={`${epicHref}/${slice.n}`} className={cn(ROW_CLASS, LINKED_CLASS)}><SliceFace slice={slice} repair={repair} /></a>;
}

interface SliceRowProps {
  slice: PortfolioSlice;
  epicHref: string | null;
  framed: boolean;
  /** The repair command of each slice that has table drift, by slice id. */
  repairs: Record<string, string>;
}

/** A slice row. It links to the slice page when the epic has a page. */
export function PortfolioSliceRow({ slice, epicHref, framed, repairs }: SliceRowProps) {
  const column = portfolioSliceColumnOf(slice.state, slice.marks);
  return (
    <li className={framed ? cn(CARD_CLASS, SLICE_RULE[column]) : undefined}>
      <SliceLink slice={slice} epicHref={epicHref} repair={repairs[slice.id] ?? null} />
    </li>
  );
}

function GroupHead({ group }: { group: PortfolioSliceGroupModel }) {
  const epic = <span className="min-w-0 truncate">{group.epicId}</span>;
  return (
    <p className={GROUP_HEAD_CLASS}>
      <span className={TAG_CLASS}>{group.member}</span>{" "}
      {group.href === null ? epic : <a href={group.href} className={GROUP_LINK_CLASS}>{epic}</a>}{" "}
      <span className="ml-auto tabular-nums">{group.slices.length}</span>
    </p>
  );
}

export function PortfolioSliceGroup({ group }: { group: PortfolioSliceGroupModel }) {
  const rowOf = (slice: PortfolioSlice) => <PortfolioSliceRow key={slice.id} slice={slice} epicHref={group.href} framed repairs={group.repairs} />;
  return (
    <li className="flex flex-col gap-1">
      <GroupHead group={group} />
      <ul className="m-0 flex list-none flex-col gap-1 p-0">{group.slices.map(rowOf)}</ul>
    </li>
  );
}
