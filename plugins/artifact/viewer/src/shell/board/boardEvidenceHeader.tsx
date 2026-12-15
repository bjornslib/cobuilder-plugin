import type { ReactElement } from "react";

import { portfolioHash } from "../portfolio/address";
import { EvidenceHeader } from "../portfolio/evidenceHeader";
import type { BoardEvidence } from "./shape";

const HEADER_CLASS = "flex shrink-0 flex-col gap-2 border-b border-line bg-surface px-4 py-2";
const WARNINGS_CLASS =
  "font-mono text-[12.5px] font-bold text-ink-mid underline decoration-line underline-offset-[3px] hover:text-accent-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function Warnings({ count, portfolio }: { count: number; portfolio: string }): ReactElement | null {
  if (count === 0) return null;
  return <a href={portfolioHash(portfolio)} className={WARNINGS_CLASS}>{count} {count === 1 ? "warning" : "warnings"}</a>;
}

/** The Evidence header of the scoped board. It holds the evidence line, the repair steps, and the count of warnings. */
export function BoardEvidenceHeader({ evidence }: { evidence: BoardEvidence }): ReactElement {
  return (
    <div className={HEADER_CLASS}>
      <EvidenceHeader line={evidence.line} steps={evidence.steps} />
      <Warnings count={evidence.warnings} portfolio={evidence.portfolio} />
    </div>
  );
}
