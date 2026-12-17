import type { ReactElement } from "react";

import { cn } from "@/lib/utils";

import type { EpicRowModel } from "./portfolioModel";

const ROW_CLASS = "rounded-md border border-line-soft bg-ground";
const INNER_CLASS = "flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2";
const LINK_CLASS = cn(
  INNER_CLASS,
  "text-ink no-underline hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
);
const LABEL_CLASS = "font-mono text-[12px] font-bold text-ink";
const STATE_CLASS = "rounded bg-surface-3 px-1.5 py-px font-mono text-[11px] font-bold text-ink";
const MARK_CLASS = "rounded border border-line px-1.5 py-px font-mono text-[11px] text-ink-mid";
const EVIDENCE_CLASS = "font-mono text-[11px] text-ink-dim";
const NO_LINK_TITLE = "This member is a plan folder with no design, so its epic has no epic page.";

function RowParts({ epic }: { epic: EpicRowModel }) {
  return (
    <>
      <span className={LABEL_CLASS}>{epic.label}</span>{" "}
      <span title="The epic state, as the portfolio report folds it from the slice states." className={STATE_CLASS}>{epic.state}</span>{" "}
      {epic.marks.map((mark) => <span key={mark} className={MARK_CLASS}>{mark} </span>)}
      <span className={EVIDENCE_CLASS}>{epic.evidence}</span>
    </>
  );
}

function EpicRow({ epic }: { epic: EpicRowModel }) {
  if (epic.href === null) {
    return <li title={NO_LINK_TITLE} className={cn(ROW_CLASS, INNER_CLASS)}><RowParts epic={epic} /></li>;
  }
  return <li className={ROW_CLASS}><a href={epic.href} className={LINK_CLASS}><RowParts epic={epic} /></a></li>;
}

export function EpicRows({ epics }: { epics: EpicRowModel[] }): ReactElement {
  return <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{epics.map((epic) => <EpicRow key={epic.id} epic={epic} />)}</ul>;
}
