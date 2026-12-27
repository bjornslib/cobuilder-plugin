import { Copy } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { cn } from "@/lib/utils";

import { useCopyPrompt, type CopyPrompt } from "../board/useCopyPrompt";
import type { PortfolioPageModel } from "./portfolioModel";

const SECTION_CLASS = "flex flex-col gap-2 rounded-lg border border-line bg-surface p-4";
const LABEL_CLASS = "m-0 font-mono text-[14px] font-bold text-ink";
const LIST_CLASS = "m-0 flex list-none flex-col gap-2 p-0";
const NOTE_CLASS = "m-0 font-serif text-[14px] text-ink-mid";
const CODE_CLASS = "select-text break-all font-mono text-[12px] text-ink";
const BUTTON_CLASS = cn(
  "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-faint transition-colors pointer-coarse:size-11",
  "hover:bg-surface-2 hover:text-ink active:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
);
const CLOSE_CLASS = cn(
  "inline-flex h-7 cursor-pointer items-center rounded-md border border-current px-2 font-mono text-[12px] font-bold",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
);

type DriftLineModel = PortfolioPageModel["drift"][number];

function Group({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <section className={SECTION_CLASS}>
      <p className={LABEL_CLASS}>{label}</p>
      {children}
    </section>
  );
}

function CopyFailure({ dismiss }: { dismiss: () => void }): ReactElement {
  return (
    <span className="inline-flex items-center gap-2 text-destructive">
      Copy failed. Select the command and copy it.
      <button type="button" onClick={dismiss} className={CLOSE_CLASS}>Close</button>
    </span>
  );
}

export function CopyResult({ copy }: { copy: CopyPrompt }): ReactElement {
  const { notice, dismiss } = copy;
  return (
    <span role="status" aria-live="polite" className="font-mono text-[12.5px]">
      {notice?.kind === "copied" && <span className="text-good">Copied</span>}
      {notice?.kind === "failed" && <CopyFailure dismiss={dismiss} />}
    </span>
  );
}

function RepairCommand({ id, repair }: { id: string; repair: string }): ReactElement {
  const copy = useCopyPrompt();
  return (
    <span className="flex flex-wrap items-center gap-2">
      <code className={CODE_CLASS}>{repair}</code>
      <button type="button" aria-label={`Copy the repair command for ${id}`} onClick={() => void copy.copy(repair)} className={BUTTON_CLASS}>
        <Copy size={14} aria-hidden="true" />
      </button>
      <CopyResult copy={copy} />
    </span>
  );
}

function sayingOf(line: DriftLineModel): string {
  if (line.kind === "behind line") return `reads ${line.derived} in the branch, but the tracker holds ${line.tableSays}`;
  return `reads ${line.derived} in the tracker, but the State cell holds ${line.tableSays}`;
}

function DriftLine({ line }: { line: DriftLineModel }): ReactElement {
  return (
    <li className="flex flex-col gap-0.5">
      <span className={NOTE_CLASS}>
        <span className="font-mono font-bold text-ink">{line.id}</span> {sayingOf(line)}
      </span>
      <RepairCommand id={line.id} repair={line.repair} />
    </li>
  );
}

function TableDriftAndBehindLines({ drift }: { drift: PortfolioPageModel["drift"] }): ReactElement | null {
  if (drift.length === 0) return null;
  return (
    <Group label="Table drift and behind lines">
      <ul className={LIST_CLASS}>{drift.map((line) => <DriftLine key={line.id} line={line} />)}</ul>
    </Group>
  );
}

function PortfolioWarnings({ warnings, pulls }: { warnings: string[]; pulls: number[] }): ReactElement | null {
  if (warnings.length === 0 && pulls.length === 0) return null;
  return (
    <Group label="Warnings">
      <ul className={LIST_CLASS}>
        {warnings.map((warning) => <li key={warning} className={NOTE_CLASS}>{warning}</li>)}
        {pulls.length > 0 && <li className={NOTE_CLASS}>Pull requests that match no slice: {pulls.map((number) => `#${number}`).join(", ")}</li>}
      </ul>
    </Group>
  );
}

function ProgramsInNoPortfolio({ programs }: { programs: string[] }): ReactElement | null {
  if (programs.length === 0) return null;
  return (
    <Group label="Programs in no portfolio">
      <ul className={LIST_CLASS}>{programs.map((program) => <li key={program} className="font-mono text-[13px] text-ink">{program}</li>)}</ul>
    </Group>
  );
}

export function ProblemLists({ model }: { model: PortfolioPageModel }): ReactElement {
  return (
    <>
      <TableDriftAndBehindLines drift={model.drift} />
      <PortfolioWarnings warnings={model.warnings} pulls={model.unmatchedPullRequests} />
      <ProgramsInNoPortfolio programs={model.programsInNoPortfolio} />
    </>
  );
}
