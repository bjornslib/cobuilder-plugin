# Structure coaching: a literature review

Date: 2026-11-29. Scope: the approaches of ADR-0049 and the E5 replay, compared with human techniques from books and papers, and with 2025 and 2026 work on agent-written code.

## How to read the evidence column

| Tag | Meaning |
|---|---|
| Abstract | I read the abstract or the publisher page. I did not read the full text |
| Summary | I read a search summary or a secondary source only. Check the paper before you cite a number |
| Book | I know the book, and a search confirmed the edition and the main model |

Most of the agent studies are preprints. Few have peer review.

## 1. The approaches that the coach uses

| # | Approach | Where it lives |
|---|---|---|
| A1 | Advice at write time to GREEN: crowded folder, name family, generic name, boundary edge | `habit_coach.py`, `structure_signals.py` |
| A2 | The new-code rule: a signal reports only on code that the change adds | ADR-0049 decision 3 |
| A3 | A Structure block from VALIDATE, outside the slice score: contract drift, cohesion, duplicate block, consumer locality | `structure_evidence.py`, `validate.md` |
| A4 | Vocabulary leads from the glossary, judged by the vocabulary agent | `shared/structure/vocabulary.py` |
| A5 | A boundary check against `boundary.yaml` | `shared/structure/boundary.py` |
| A6 | A whole-repository view, ranked by change count, with group signals: twin name, co-change group, duplicate group | `structure_evidence.py --repo` |
| A7 | Review mode turns `debt` findings into a backlog design | E9 slice 15 |
| A8 | A replay with the signals on and off decides what enters the score | E5, `evaluation.md` |

The replay of 2026-11-14 showed no gain. GREEN saw the crowded-folder advice in 15 of 15 slices and kept the flat layout each time. Its scope contract forbids a move of the files of earlier slices. The follow-on tasks were too easy to show a difference.

## 2. Human techniques

### 2.1 Modules and coupling

| Source | Main idea | Link to the coach |
|---|---|---|
| Parnas, "On the criteria to be used in decomposing systems into modules", CACM 1972 (Book-level classic) | Put each design decision that is likely to change behind one module | The co-change group (A6) is the measured form of this rule. Files that change together but live apart break it |
| Ousterhout, *A Philosophy of Software Design*, 2nd ed. 2021 (Book) | Prefer deep modules: a small interface over a large body. Many shallow modules add complexity | It matches the "Modular Mirage" line of VALIDATE. A split that only passes a size limit gives shallow files |
| Khononov, *Balancing Coupling in Software Design*, Addison-Wesley 2024 (Book) | Coupling has three dimensions: integration strength, distance, and volatility. Strong coupling over a short distance is fine. Strong coupling over a long distance is a problem when the parts change often | The coach measures distance (folders, contexts) and volatility (change count). It does not measure strength. Contract drift with untouched callers is the nearest proxy |
| Evans, *Domain-Driven Design*, 2003 (Book) | One ubiquitous language, inside one bounded context | A4 and A5 follow this directly |

### 2.2 Change history as evidence

| Source | Main idea | Link to the coach |
|---|---|---|
| Tornhill, *Your Code as a Crime Scene*, 2nd ed. 2024 (Book) | Rank code by change frequency (hotspots). Change coupling predicts defects, and it is a problem when it crosses an architecture boundary | A6 already ranks by change count, and the co-change group is change coupling. The book supports the ranking, not the earlier weighted formula that ADR-0049 rejected |
| Mo, Cai, Kazman, Xiao, "Hotspot Patterns", WICSA 2015, and a later TSE paper (Summary) | Two history-plus-structure patterns, Unstable Interface and Implicit Cross-module Dependency, track error-prone files better than structure alone. A file in more patterns is more error-prone | Contract drift (A3) is close to Unstable Interface. The co-change group across folders is close to Implicit Cross-module Dependency. Neither signal is in the coach today, only in VALIDATE and review |

### 2.3 When to change structure

| Source | Main idea | Link to the coach |
|---|---|---|
| Beck, *Tidy First?*, O'Reilly 2023 (Book) | Keep structure changes apart from behaviour changes, in their own pull request or commit. Tidy first, tidy after, or note the mess for later | This explains the replay result. GREEN owns a behaviour change, so it is the wrong role for a structure change |
| Fowler, *Refactoring*, 2nd ed. 2018 (Book) | Preparatory refactoring: make the change easy, then make the easy change | It names a step before a slice, owned by a role that may move files |
| Feathers, *Working Effectively with Legacy Code*, 2004 (Book) | Change old code only behind tests, in small seams | It supports A2. A rule that ignores old debt lets the team improve only what it touches |

### 2.4 Review

| Source | Main idea | Link to the coach |
|---|---|---|
| Mäntylä and Lassenius, IEEE TSE 35(3), 2009 (Summary) | 75% of the defects that code review finds do not change behaviour. They make the code easier to understand and change. Beller et al. 2014 found the same split in open source | Review, not tests, is where structure problems surface. VALIDATE and architect review mode are the right hosts for A3 and A6 |

## 3. Work on AI-written code, 2025 and 2026

### 3.1 What happens to quality

| Source | Finding | Tag |
|---|---|---|
| He, Miller et al., "Does AI-Assisted Coding Deliver?", arXiv 2511.04427, MSR 2026 | 806 to 807 repositories that adopted Cursor, against matched controls. Lines added rose 3 to 5 times for about two months. Static-analysis warnings and code complexity rose and stayed up. Version 2 gives about 30% and 41%. The rise drives the later slowdown | Summary |
| arXiv 2601.13597 | The same design on autonomous agents (AIDev data): warnings up about 18%, cognitive complexity up about 39% | Summary |
| Liu, Widyasari, Zhao, Irsan, Lo, "Debt Behind the AI Boom", arXiv 2603.28592 | Over 6,000 repositories and five tools. Issues that AI commits add often persist as technical debt | Summary |
| Xia and Miller, arXiv 2607.09902 | One year of line tracking in 182 projects. Agent code gets 46% more corrective maintenance, and more security weaknesses. Projects that merge more code without review carry a larger burden | Summary |
| Zhu, Tsantalis, Rigby, "AI-Generated Smells", arXiv 2605.02741 | Code volume predicts architecture smells (rho 0.94 in one review). Agents split code into files without semantic cohesion, the "Modular Mirage" | Summary |
| GitClear, "AI Copilot Code Quality", February 2025 | 211 million changed lines. Duplicated blocks rose about 8 times in 2024, and moved lines fell below copied lines. GitClear sells analytics, so treat it as vendor data | Summary |
| Borg et al., "Echoes of AI", arXiv 2507.00788, EMSE 2026 | 151 participants. Developers who later changed AI-assisted code showed no maintainability difference against control | Summary |
| DORA, *State of AI-assisted Software Development*, 2025 | AI amplifies the system around it. Teams with loosely coupled architectures and fast feedback gain. Tightly coupled teams gain little | Summary |

The field data points one way, and the one controlled human experiment does not. The difference may be scale: "Echoes of AI" measures one feature, and the field studies measure months of agent output.

### 3.2 Why it happens

| Source | Finding | Tag |
|---|---|---|
| Orlanski et al., SlopCodeBench, arXiv 2603.24755, NeurIPS 2026 | Structural erosion rose in 77% of agent runs, and verbosity in 75.5%. Human code stayed flat. Quality guidance in the prompt lowered the start level by up to a third, but not the rate | Summary |
| "Is Agent Code Less Maintainable Than Human Code?", arXiv 2606.21804 | Agents resolve fewer tasks when they build on agent code than on human code, by up to 13.1%. The clearest signals were changes to input validation and error handling. Common maintainability metrics did not show the gap | Summary |
| Horikawa et al., "Agentic Refactoring", arXiv 2511.04824 | 15,451 refactorings in agent pull requests. Most are local edits: change a variable type, rename a parameter or variable | Summary |
| Ottenhof et al., "How do Agents Refactor", arXiv 2601.20160 | Agent refactorings are mostly annotation changes. Developers make more varied structural changes | Summary |
| Tian et al., "Refactoring Runaway", arXiv 2605.22526 | Agents tangle refactorings with fixes less often than humans (21% against 37%). Tangled refactorings lower compilability. A refinement step that removes unsafe ones raised compilability from 19% to 38% | Abstract |
| Jiang et al., "Your Wish Is My Commit", arXiv 2610.36346 | Asked to refactor again and again, every model kept editing, up to 31 times the original code. None stopped when the code was already clean | Abstract |

### 3.3 What helps

| Source | Finding | Tag |
|---|---|---|
| Hagatulah, Borg, Söderberg, arXiv 2610.33343 | An agent with code-smell reports and CodeHealth scores through an MCP server made 21 to 26 points more effective refactorings, structural not cosmetic. Below a CodeHealth of 4.9 to 7.1 the guided changes risk regression. Guided runs used 3 to 5 times more tokens | Abstract |
| Borg, Tornhill et al., "Code for Machines, Not Just Humans", arXiv 2601.02200 | On 5,000 Python files, LLM refactoring broke healthy code less often, a 15 to 30% risk reduction | Summary |
| Trivedi, Schmitt (SonarSource), arXiv 2605.20049 | Six pairs of repositories that differ only in cleanliness. The pass rate of Claude Code did not change. Clean code used 7 to 8% fewer tokens and about 34% fewer file revisits | Summary |
| Gloaguen et al., "Evaluating AGENTS.md", arXiv 2602.11988, ICLR 2026 | Repository context files gave no gain in task success on average, and raised cost by over 20%. Write only the minimum requirements | Summary |
| Canedo, "Architecture as Capability Equalizer", arXiv 2608.21747 | Five formats with the same architecture facts, six models, 90 trials. Format mattered little on strong models and much on weak ones. TypeScript contracts with ArchUnit-style rules raised route coverage on the weakest model from 33% to 100% | Abstract |
| Böckeler, "Harness engineering for coding agent users", martinfowler.com, April 2026 | Split controls into feedforward guides and feedback sensors, and into computational and inferential checks. Architecture fitness functions, such as ArchUnit tests in an agent hook, are sensors | Summary |

### 3.4 How to measure it

| Source | Design | Tag |
|---|---|---|
| CodeThread, in arXiv 2606.21804 | Chains of agent-then-agent against human-then-agent on the same tasks. The resolve rate of the second step measures maintainability | Summary |
| Chen et al., SWE-CI, arXiv 2603.03823 | 100 tasks, each about 71 commits of real history, up to 20 rounds. EvoScore rewards correctness on later changes | Summary |
| Deng et al., SWE-Milestone, arXiv 2603.13428 | Streams of milestone tasks. Scores fell from over 80% on isolated tasks to 38% in continuous runs | Abstract |

## 4. What the evidence says about each approach

| # | Approach | Support | Gap that the literature shows |
|---|---|---|---|
| A1 | Advice to GREEN | Feedback beats feedforward (SlopCodeBench, AGENTS.md study, Böckeler) | The advice goes to the wrong role. Beck and Fowler put structure work in its own step. The replay confirms it |
| A2 | New-code rule | Feathers. A ratchet keeps old debt silent | Agent debt persists after merge (Liu et al.), so old agent code also needs a path to repair. A6 and A7 give that path |
| A3 | VALIDATE Structure block | Review finds evolvability defects (Mäntylä). Unreviewed merges carry more debt (Xia and Miller) | 2606.21804 names input validation and error handling. Contract drift covers raised and caught errors, not input checks |
| A4 | Vocabulary leads | Evans | No agent study measured a glossary |
| A5 | Boundary check | Fitness functions (Böckeler). Contract formats help weak models (Canedo) | The replay used Haiku, a weaker model. A typed rule in the message may matter more for it than prose |
| A6 | Whole-repository view | Tornhill, Mo et al., Khononov on volatility | Integration strength is not measured. The co-change group is not weighted by boundary crossing |
| A7 | Debt to a backlog design | Beck: note the mess, return later | An agent refactor step needs a stop rule (2610.36346) and a quality floor (2610.33343) |
| A8 | Replay | A controlled replay is the right idea | The follow-on tasks had no room to fail. CodeThread and SWE-CI use longer chains and real history |

## 5. Ideas the literature suggests

1. **A tidy step between slices.** The orchestrator, or a new role with move rights, reads the open structure findings after VALIDATE. It makes one structure-only commit before the next RED. Its scope is the named finding keys, and it stops when those keys clear. This follows Beck and Fowler, and the stop rule answers 2610.36346.
2. **A harder replay.** Build chains of five or more slices on one seed, then run follow-on tasks that need the earlier code to change. Measure the resolve rate of each step, as CodeThread does. Add a seed with a reason to copy code and to cross the boundary.
3. **Input-validation drift.** Extend Python contract drift to report a removed or weakened input check in a public function. 2606.21804 names it as the clearest maintenance signal.
4. **A typed boundary message.** Show the boundary rule to GREEN as a rule line from `boundary.yaml`, not as prose. Test it on Haiku first, where Canedo saw the largest effect.
5. **A quality floor for agent refactoring.** Do not send a refactor step to a file below a health threshold without tests first. 2610.33343 found regressions below CodeHealth 4.9 to 7.1. The threshold for this repository is unknown.

## Sources

- Parnas 1972, CACM 15(12). Ousterhout 2021. Evans 2003. Feathers 2004. Fowler 2018.
- [Khononov 2024, Pearson](https://www.pearson.com/en-us/subject-catalog/p/balancing-coupling-in-software-design-successful-software-architecture-in-general-and-distributed-systems/P200000000372/9780137353576)
- [Tornhill 2024, O'Reilly](https://www.oreilly.com/library/view/your-code-as/9798888650837/)
- [Beck 2023, O'Reilly](https://www.oreilly.com/library/view/tidy-first/9781098151232)
- [Mo et al., Hotspot Patterns](https://researchwith.stevens.edu/en/publications/hotspot-patterns-the-formal-definition-and-automatic-detection-of/)
- [Mäntylä and Lassenius 2009](https://mmantyla.github.io/wiki/What+Types+of+Defects+Are+Really+Discovered+in+Code+Reviews%253F.html)
- [arXiv 2511.04427](https://arxiv.org/abs/2511.04427), [arXiv 2601.13597](https://arxiv.org/pdf/2601.13597), [arXiv 2603.28592](https://arxiv.org/abs/2603.28592), [arXiv 2607.09902](https://arxiv.org/abs/2607.09902), [arXiv 2605.02741](https://arxiv.org/html/2605.02741v1)
- [GitClear 2025 coverage](https://www.devclass.com/ai-ml/2025/02/20/ai-is-eroding-code-quality-states-new-in-depth-report/1626250), [arXiv 2507.00788](https://arxiv.org/abs/2507.00788v3), [DORA 2025](https://dora.dev/dora-report-2025/)
- [arXiv 2603.24755](https://arxiv.org/abs/2603.24755), [arXiv 2606.21804](https://arxiv.org/pdf/2606.21804), [arXiv 2511.04824](https://arxiv.org/abs/2511.04824), [arXiv 2601.20160](https://arxiv.org/abs/2601.20160v1), [arXiv 2605.22526](https://arxiv.org/abs/2605.22526), [arXiv 2610.36346](https://arxiv.org/abs/2610.36346)
- [arXiv 2610.33343](https://arxiv.org/abs/2610.33343), [arXiv 2601.02200](https://arxiv.org/html/2601.02200v1), [arXiv 2605.20049](https://arxiv.org/html/2605.20049), [arXiv 2602.11988](https://arxiv.org/html/2602.11988), [arXiv 2608.21747](https://arxiv.org/abs/2608.21747), [Böckeler 2026](https://www.martinfowler.com/articles/harness-engineering.html)
- [arXiv 2603.03823](https://arxiv.org/abs/2603.03823), [arXiv 2603.13428](https://arxiv.org/abs/2603.13428)
