import type { ReactElement } from "react";

const LINE_CLASS = "m-0 font-mono text-[12.5px] text-ink-mid";
const STEPS_CLASS = "m-0 flex max-w-[68ch] list-decimal flex-col gap-1 pl-6 font-serif text-[14px] text-ink-mid";

export function EvidenceHeader({ line, steps }: { line: string; steps: string[] }): ReactElement | null {
  if (line === "") return null;
  return (
    <div className="flex flex-col gap-2">
      <p className={LINE_CLASS}>{line}</p>
      {steps.length > 0 && <ol className={STEPS_CLASS}>{steps.map((step) => <li key={step}>{step}</li>)}</ol>}
    </div>
  );
}
