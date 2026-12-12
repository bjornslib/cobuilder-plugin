import type { HoursRow, SliceHoursEntity } from "@/data/types";

import { SubHead } from "../atoms";

export const NOT_RECORDED = "not recorded";

const CELL_CLASS = "min-w-0 px-2 py-1.5 align-top font-serif text-[15.5px] text-foreground";
const SOURCE_CLASS = "mt-0.5 block font-mono text-[12px] text-ink-dim";

function figureOf(hours: number | null): string {
  return hours === null ? NOT_RECORDED : String(hours);
}

function HoursHead() {
  return (
    <thead>
      <tr className="border-b border-line-soft font-mono text-[12px] text-ink-dim uppercase">
        <th scope="col" className="px-2 py-1.5 font-normal">Kind</th>
        <th scope="col" className="px-2 py-1.5 font-normal">Hours</th>
      </tr>
    </thead>
  );
}

function HoursLine({ row }: { row: HoursRow }) {
  return (
    <tr className="border-b border-line-soft last:border-b-0">
      <th scope="row" className={CELL_CLASS + " font-normal"}>{row.kind}</th>
      <td className={CELL_CLASS}>
        {figureOf(row.hours)}
        <span className={SOURCE_CLASS}>{row.text}</span>
      </td>
    </tr>
  );
}

function HoursTable({ rows }: { rows: HoursRow[] }) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <HoursHead />
        <tbody>{rows.map((row, index) => <HoursLine key={`${index}-${row.kind}`} row={row} />)}</tbody>
      </table>
    </div>
  );
}

interface GroupProps {
  label: string;
  rows: HoursRow[];
  total: number | null;
}

function HoursGroup({ label, rows, total }: GroupProps) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <SubHead>{label}</SubHead>
      {rows.length > 0 ? <HoursTable rows={rows} /> : null}
      <p className="m-0 font-mono text-[13px] font-bold text-ink-mid">
        {label}: {figureOf(total)}
      </p>
    </div>
  );
}

export function SliceHoursItem({ hours }: { hours: SliceHoursEntity | undefined }) {
  return (
    <div data-trail-item="hours" className="grid min-w-0 grid-cols-1 gap-4 @lg:grid-cols-2">
      <HoursGroup label="Human hours" rows={hours?.human ?? []} total={hours?.human_total ?? null} />
      <HoursGroup label="AI hours" rows={hours?.ai ?? []} total={hours?.ai_total ?? null} />
    </div>
  );
}
