import type { ReactElement } from "react";

import { cn } from "@/lib/utils";

import type { PortfolioListModel, PortfolioListRow } from "./portfolioModel";

export interface PortfolioListPageProps {
  /** Null while the index loads. */
  model: PortfolioListModel | null;
  /** The name that the address asked for and the index lacks, or null. */
  unknown: string | null;
}

const PAGE_CLASS = "flex min-w-0 flex-col gap-4 bg-ground px-6 py-6";
const HEADING_CLASS = "m-0 font-mono text-[13px] font-bold tracking-[0.02em] text-ink uppercase";
const ROW_CLASS = "flex flex-col gap-1.5 rounded-lg border border-line bg-surface p-4";
const LINK_CLASS = "font-serif text-[17px] font-bold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const CHIP_CLASS = "inline-flex w-fit items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold uppercase";
const NOTE_CLASS = "m-0 max-w-[68ch] font-serif text-[14px] text-ink-mid";

function InvalidStatus({ reason }: { reason: string | null }) {
  return (
    <>
      <span className={cn(CHIP_CLASS, "border-destructive bg-danger-wash text-destructive")}>invalid</span>
      {reason !== null && <p className={NOTE_CLASS}>{reason}</p>}
    </>
  );
}

function OkStatus() {
  return <span className={cn(CHIP_CLASS, "border-line bg-ground text-ink-mid")}>ok</span>;
}

function PortfolioRow({ row }: { row: PortfolioListRow }) {
  return (
    <li className={ROW_CLASS}>
      <a href={row.href} className={LINK_CLASS}>{row.title}</a>
      <p className={NOTE_CLASS}>{row.outcome}</p>
      {row.status === "invalid" ? <InvalidStatus reason={row.reason} /> : <OkStatus />}
    </li>
  );
}

function UnknownNotice({ name }: { name: string }) {
  return (
    <p role="status" className={cn(NOTE_CLASS, "rounded-md border border-line bg-surface px-3 py-1.5 font-mono text-[12.5px]")}>
      The record index holds no portfolio named “{name}”. This is the list of portfolios.
    </p>
  );
}

function Body({ model }: { model: PortfolioListModel | null }) {
  if (model === null) return <p role="status" className={NOTE_CLASS}>Loading the record index</p>;
  if (model.emptyReason !== null) return <p className={NOTE_CLASS}>{model.emptyReason}</p>;
  return <ul className="m-0 flex list-none flex-col gap-3 p-0">{model.rows.map((row) => <PortfolioRow key={row.name} row={row} />)}</ul>;
}

export function PortfolioListPage({ model, unknown }: PortfolioListPageProps): ReactElement {
  return (
    <div className={PAGE_CLASS}>
      <h1 className={HEADING_CLASS}>Portfolios</h1>
      {unknown !== null && <UnknownNotice name={unknown} />}
      <Body model={model} />
    </div>
  );
}
