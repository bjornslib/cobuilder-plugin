import type { ReactElement, ReactNode } from "react";

import type { PortfolioPageModel } from "./portfolioModel";

const SECTION_CLASS = "flex flex-col gap-2 rounded-lg border border-line bg-surface p-4";
const LABEL_CLASS = "m-0 font-mono text-[14px] font-bold text-ink";
const LIST_CLASS = "m-0 flex list-none flex-col gap-2 p-0";
const NOTE_CLASS = "m-0 font-serif text-[14px] text-ink-mid";
const CODE_CLASS = "select-text break-all font-mono text-[12px] text-ink";

function Group({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <section className={SECTION_CLASS}>
      <p className={LABEL_CLASS}>{label}</p>
      {children}
    </section>
  );
}

function DriftLine({ line }: { line: PortfolioPageModel["drift"][number] }): ReactElement {
  return (
    <li className="flex flex-col gap-0.5">
      <span className={NOTE_CLASS}>
        <span className="font-mono font-bold text-ink">{line.id}</span>{" "}
        the table says {line.tableSays}, the evidence derives {line.derived}
      </span>
      <code className={CODE_CLASS}>{line.repair}</code>
    </li>
  );
}

function DriftLines({ drift }: { drift: PortfolioPageModel["drift"] }): ReactElement | null {
  if (drift.length === 0) return null;
  return (
    <Group label="Drift">
      <ul className={LIST_CLASS}>{drift.map((line) => <DriftLine key={line.id} line={line} />)}</ul>
    </Group>
  );
}

function Warnings({ warnings, pulls }: { warnings: string[]; pulls: number[] }): ReactElement | null {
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

function UnheldPrograms({ programs }: { programs: string[] }): ReactElement | null {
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
      <DriftLines drift={model.drift} />
      <Warnings warnings={model.warnings} pulls={model.unmatchedPullRequests} />
      <UnheldPrograms programs={model.programsInNoPortfolio} />
    </>
  );
}
