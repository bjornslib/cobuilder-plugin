import type { ReactElement } from "react";

import { portfolioBoardHref } from "../board/address";
import { ProblemLists } from "./driftList";
import { EvidenceHeader } from "./evidenceHeader";
import { MemberTable } from "./memberTable";
import type { PortfolioPageModel } from "./portfolioModel";

const PAGE_CLASS = "flex min-w-0 flex-col gap-4 bg-ground px-6 py-6";
const HEADING_CLASS = "m-0 font-serif text-[22px] font-bold text-ink";
const NOTE_CLASS = "m-0 max-w-[68ch] font-serif text-[14px] text-ink-mid";
const LINE_CLASS = "m-0 font-mono text-[12.5px] text-ink-mid";
const LINK_CLASS =
  "font-mono text-[12.5px] text-ink-mid underline decoration-line underline-offset-[3px] hover:text-accent-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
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

function BoardLinks({ model }: { model: PortfolioPageModel }): ReactElement {
  return (
    <nav aria-label="Boards" className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <a href={portfolioBoardHref(model.name)} className={LINK_CLASS}>Open the board of this portfolio</a>
      {model.members.map((member) => (
        <a key={member.program} href={portfolioBoardHref(model.name, member.program)} className={LINK_CLASS}>Board of {member.program}</a>
      ))}
    </nav>
  );
}

export function PortfolioPage({ model }: { model: PortfolioPageModel }): ReactElement {
  return (
    <div className={PAGE_CLASS}>
      <Intro model={model} />
      <EvidenceHeader line={model.evidenceLine} steps={model.repairSteps} />
      {model.headline !== "" && <p className={LINE_CLASS}>{model.headline}</p>}
      {model.status === "ok" && <BoardLinks model={model} />}
      <MemberTable members={model.members} left={model.left} />
      <ProblemLists model={model} />
    </div>
  );
}
