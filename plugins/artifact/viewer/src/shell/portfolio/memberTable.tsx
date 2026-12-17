import { useId, useState, type ReactElement } from "react";

import { cn } from "@/lib/utils";

import { EpicRows } from "./epicRows";
import type { MemberRowModel } from "./portfolioModel";

const COUNT_STATES = ["merged", "integrated", "validated", "in progress", "planned", "unknown", "cut"] as const;
const SECTION_CLASS = "flex flex-col gap-2 rounded-lg border border-line bg-surface p-4";
const HEAD_CLASS = "m-0 flex items-baseline gap-3 font-mono text-[14px] font-bold text-ink";
const TOGGLE_CLASS = cn(
  "flex cursor-pointer items-baseline gap-3 border-0 bg-transparent p-0 text-left font-mono text-[14px] font-bold text-ink",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
);
const NOTE_CLASS = "m-0 font-serif text-[14px] text-ink-mid";
const COUNTS_CLASS = "m-0 font-mono text-[12px] text-ink-mid";
export const NO_EPIC_TEXT = "No epic is counted for this member.";

function Counts({ counts }: { counts: MemberRowModel["counts"] }) {
  const parts = COUNT_STATES.filter((state) => counts[state] > 0).map((state) => `${counts[state]} ${state}`);
  return <p className={COUNTS_CLASS}>{parts.length === 0 ? "No slice is counted." : parts.join(", ")}</p>;
}

function Epics({ member, id }: { member: MemberRowModel; id: string }) {
  if (member.epics.length === 0) return <p id={id} className={NOTE_CLASS}>{NO_EPIC_TEXT}</p>;
  return <div id={id}><EpicRows epics={member.epics} /></div>;
}

function MemberHead({ member, open, bodyId, onToggle }: { member: MemberRowModel; open: boolean; bodyId: string; onToggle: () => void }) {
  return (
    <h2 className={HEAD_CLASS}>
      <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={onToggle} className={TOGGLE_CLASS}>
        <span>{member.program}</span>{" "}
        <span className="text-ink-mid">{member.stage ?? "no stage"}</span>
      </button>
    </h2>
  );
}

function MemberRow({ member }: { member: MemberRowModel }): ReactElement {
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  return (
    <section className={SECTION_CLASS}>
      <MemberHead member={member} open={open} bodyId={bodyId} onToggle={() => setOpen(!open)} />{" "}
      <Counts counts={member.counts} />{" "}
      {open && <Epics member={member} id={bodyId} />}
    </section>
  );
}

function LeftRow({ member }: { member: MemberRowModel }) {
  return (
    <li className="flex flex-col gap-0.5">
      <span className="font-mono text-[13px] font-bold text-ink">{member.program}</span>
      <span className={NOTE_CLASS}>{member.left?.date} {member.left?.reason}</span>
    </li>
  );
}

function LeftList({ left }: { left: MemberRowModel[] }) {
  if (left.length === 0) return null;
  return (
    <section className={SECTION_CLASS}>
      <p className={HEAD_CLASS}>Left</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">{left.map((member) => <LeftRow key={member.program} member={member} />)}</ul>
    </section>
  );
}

export function MemberTable({ members, left }: { members: MemberRowModel[]; left: MemberRowModel[] }): ReactElement {
  return (
    <div className="flex flex-col gap-3">
      {members.map((member) => <MemberRow key={member.program} member={member} />)}
      <LeftList left={left} />
    </div>
  );
}
