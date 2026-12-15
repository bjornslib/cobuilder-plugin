import type { ReactElement } from "react";

import { MemberTable } from "./memberTable";
import type { PortfolioPageModel } from "./portfolioModel";

const PAGE_CLASS = "flex min-w-0 flex-col gap-4 bg-ground px-6 py-6";
const HEADING_CLASS = "m-0 font-serif text-[22px] font-bold text-ink";
const NOTE_CLASS = "m-0 max-w-[68ch] font-serif text-[14px] text-ink-mid";
const LINE_CLASS = "m-0 font-mono text-[12.5px] text-ink-mid";

export function PortfolioPage({ model }: { model: PortfolioPageModel }): ReactElement {
  return (
    <div className={PAGE_CLASS}>
      <h1 className={HEADING_CLASS}>{model.title}</h1>
      <p className={NOTE_CLASS}>{model.outcome}</p>
      {model.headline !== "" && <p className={LINE_CLASS}>{model.headline}</p>}
      <p className={LINE_CLASS}>{model.evidenceLine}</p>
      <MemberTable members={model.members} left={model.left} />
    </div>
  );
}
