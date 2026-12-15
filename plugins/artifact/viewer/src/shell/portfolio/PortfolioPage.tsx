import type { ReactElement } from "react";

import { ProblemLists } from "./driftList";
import { EvidenceHeader } from "./evidenceHeader";
import { MemberTable } from "./memberTable";
import type { PortfolioPageModel } from "./portfolioModel";

const PAGE_CLASS = "flex min-w-0 flex-col gap-4 bg-ground px-6 py-6";
const HEADING_CLASS = "m-0 font-serif text-[22px] font-bold text-ink";
const NOTE_CLASS = "m-0 max-w-[68ch] font-serif text-[14px] text-ink-mid";
const LINE_CLASS = "m-0 font-mono text-[12.5px] text-ink-mid";
const REASON_CLASS = "m-0 max-w-[68ch] rounded-md border border-destructive bg-danger-wash px-3 py-2 font-serif text-[14px] text-destructive";

function Intro({ model }: { model: PortfolioPageModel }): ReactElement {
  return (
    <>
      <h1 className={HEADING_CLASS}>{model.title}</h1>
      <p className={NOTE_CLASS}>{model.outcome}</p>
      {model.status === "invalid" && <p className={REASON_CLASS}>{model.reason}</p>}
    </>
  );
}

export function PortfolioPage({ model }: { model: PortfolioPageModel }): ReactElement {
  return (
    <div className={PAGE_CLASS}>
      <Intro model={model} />
      <EvidenceHeader line={model.evidenceLine} steps={model.repairSteps} />
      {model.headline !== "" && <p className={LINE_CLASS}>{model.headline}</p>}
      <MemberTable members={model.members} left={model.left} />
      <ProblemLists model={model} />
    </div>
  );
}
