import { useId, useState } from "react";

import type { PortfolioSlice } from "@/data/types/portfolio";
import { cn } from "@/lib/utils";

import { MarkChips } from "./markChips";
import { PortfolioSliceRow, SLICE_PIP } from "./portfolioSliceCard";
import type { PortfolioEpicCardModel } from "./shape";
import { PORTFOLIO_COLUMNS, portfolioColumnOf, portfolioSliceColumnOf, SHAPE_GLYPH, type PortfolioColumnKey } from "./status";

const CARD_CLASS = "relative overflow-clip rounded-lg border border-l-[3px] border-line-soft bg-surface p-2 shadow-card hover:bg-surface-2";
const TARGET_CLASS = cn(
  "absolute inset-0 after:absolute after:inset-0 after:content-['']",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
);
const TOGGLE_CLASS = cn(
  "relative -mx-2 -mb-2 mt-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-2 border-t border-dashed border-line px-2 py-1.5 text-left font-mono text-[10.5px] text-ink-dim",
  "transition-colors duration-[var(--motion-hover)] ease-[var(--ease)] hover:bg-surface-2 active:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
);
const LIST_CLASS = "relative -mx-2 -mb-2 flex animate-[board-panel-in_var(--motion-panel)_var(--ease)] list-none flex-col gap-0.5 border-t border-line-soft p-1";
const TAG_CLASS = "rounded border border-line bg-surface-2 px-1.5 py-px font-mono text-[10.5px] text-ink-mid";

const RULE: Record<PortfolioColumnKey, string> = {
  planned: "border-l-ink-faint",
  in_progress: "border-l-warn",
  done: "border-l-good",
  unknown: "border-l-ink-faint",
  cut: "border-l-line",
};
const PILL: Record<PortfolioColumnKey, string> = {
  planned: "bg-surface-3 text-ink-dim",
  in_progress: "bg-warn-wash text-warn",
  done: "bg-good-wash text-good",
  unknown: "bg-surface-3 text-ink-dim",
  cut: "bg-surface-3 text-ink-dim",
};

function StatePill({ column, word }: { column: PortfolioColumnKey; word: string }) {
  const shape = PORTFOLIO_COLUMNS.find((one) => one.key === column)?.shape ?? null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-px font-mono text-[10.5px]", PILL[column])}>
      {shape !== null && <span aria-hidden="true">{SHAPE_GLYPH[shape]}</span>}
      {word}
    </span>
  );
}

function CardIdentity({ card }: { card: PortfolioEpicCardModel }) {
  const epicId = card.epic.id.split("/")[1] ?? card.epic.id;
  return (
    <p className="m-0 flex items-baseline gap-1.5">
      <span className={TAG_CLASS}>{card.member}</span>{" "}
      <span className="min-w-0 truncate font-mono text-[12px] font-semibold text-ink">{epicId}</span>{" "}
    </p>
  );
}

function toggleName(open: boolean, card: PortfolioEpicCardModel): string {
  const count = card.slices.length;
  return `${open ? "Hide" : "Show"} the ${count} ${count === 1 ? "slice" : "slices"} of ${card.epic.id}`;
}

function TogglePips({ card, open }: { card: PortfolioEpicCardModel; open: boolean }) {
  const count = card.slices.length;
  return (
    <>
      <span aria-hidden="true" className="flex flex-wrap gap-0.5">
        {card.slices.map((slice) => <span key={slice.id} className={SLICE_PIP[portfolioSliceColumnOf(slice.state, slice.marks)]} />)}
      </span>
      <span className="ml-auto whitespace-nowrap tabular-nums">{count} {count === 1 ? "slice" : "slices"}</span>
      <span aria-hidden="true" className={cn("text-[10px] transition-transform duration-[var(--motion-panel)] ease-[var(--ease)]", open && "rotate-180")}>▾</span>
    </>
  );
}

function SliceList({ id, card }: { id: string; card: PortfolioEpicCardModel }) {
  const rowOf = (slice: PortfolioSlice) => <PortfolioSliceRow key={slice.id} slice={slice} epicHref={card.href} framed={false} repairs={card.repairs} />;
  return <ul id={id} className={LIST_CLASS}>{card.slices.map(rowOf)}</ul>;
}

function useListToggle(nameOf: (open: boolean) => string) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = { "aria-label": nameOf(open), "aria-expanded": open, "aria-controls": id, onClick: () => setOpen(!open) };
  return { open, id, button };
}

function SliceToggle({ card }: { card: PortfolioEpicCardModel }) {
  const list = useListToggle((open) => toggleName(open, card));
  return (
    <>
      <button type="button" {...list.button} className={TOGGLE_CLASS}>
        <TogglePips card={card} open={list.open} />
      </button>
      {list.open && <SliceList id={list.id} card={card} />}
    </>
  );
}

function EpicFace({ card, column }: { card: PortfolioEpicCardModel; column: PortfolioColumnKey }) {
  return (
    <>
      <CardIdentity card={card} />
      <p className="m-0 mt-1.5 flex flex-wrap items-center gap-1.5">
        <StatePill column={column} word={card.statusWord} />
      </p>
      <MarkChips marks={card.marks} id={card.epic.id} repair={Object.values(card.repairs)[0] ?? null} className="mt-1.5" />
    </>
  );
}

export function PortfolioEpicCard({ card }: { card: PortfolioEpicCardModel }) {
  const column = portfolioColumnOf(card.statusWord);
  return (
    <li className={cn(CARD_CLASS, RULE[column])}>
      {card.href !== null && <a href={card.href} aria-label={`Open epic ${card.epic.id}`} className={TARGET_CLASS} />}
      <EpicFace card={card} column={column} />
      {card.slices.length > 0 && <SliceToggle card={card} />}
    </li>
  );
}
