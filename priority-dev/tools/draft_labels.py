"""Draft a label for each stop brief with a live model. The engineer corrects and confirms every draft later.

The drafter is the reflection model of `.env`, so the model that gets scored is not the model that drafts. A draft
holds no `confirmed_by` or `confirmed_on`, so `fixtures check` rejects it until the engineer confirms it.
The guide and the payload shapes come from `fixtures/real/drafting/`, which Git ignores.
"""
from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import litellm

from priority import model_settings as config
from priority.evaluation.labels import MAX_STEPS, PRIORITIES, STEP_KINDS

DRAFTING = Path(__file__).resolve().parents[1] / "fixtures" / "real" / "drafting"
THREADS = 3
MAX_TOKENS = 16000
STATUSES = ("done", "waiting_answer", "waiting_permission", "blocked", "failed", "continuing")
ANSWER_CLASSES = ("none", "decide", "approve_continue", "pick_default", "external_action", "provide_fact")
RISKS = ("low", "medium", "high")
HINTS = ("now", "soon", "can_wait")

FACTS = f"""Write one JSON object for the stop. Its keys:
- "status": one of {list(STATUSES)}. What the session does now.
- "needs_human": true only when no rule and no agent can give the answer.
- "answer_class": one of {list(ANSWER_CLASSES)}.
- "risk": one of {list(RISKS)}. The risk of acting for the developer.
- "priority_hint": one of {list(HINTS)}.
- "ambiguous": true when two readings of the brief are both fair.
- "why": one sentence on why these facts and these steps.
- "payloads": the reference payload, a list of 0 to {MAX_STEPS} steps, as the guide describes. No priority inside a step.
- "priority": one of {list(PRIORITIES)} for the whole proposal. P3 when no step is notify or ask_human.
Reply with the JSON object only."""


def system_prompt() -> str:
    """The guide up to its output section, the payload shapes, and the label keys."""
    guide = (DRAFTING / "GUIDE.md").read_text(encoding="utf-8")
    guide = guide.split("## What you may read")[0] + "## The output shape" + guide.split("## The output shape")[1]
    guide = guide.split("## What you write")[0]
    shapes = json.dumps(json.loads((DRAFTING / "shapes.json").read_text(encoding="utf-8")))
    return f"{guide}\n## Payload shapes\n{shapes}\n\n## Your output\n{FACTS}"


def parse(reply: str) -> dict:
    """The JSON object of a reply, checked against the label vocabulary. Raises ValueError on any fault."""
    found = re.search(r"\{.*\}", reply, re.DOTALL)
    if found is None:
        raise ValueError("no JSON object in the reply")
    label = json.loads(found.group(0))
    for key, allowed in (("status", STATUSES), ("answer_class", ANSWER_CLASSES), ("risk", RISKS),
                         ("priority_hint", HINTS), ("priority", PRIORITIES)):
        if label.get(key) not in allowed:
            raise ValueError(f"{key} is {label.get(key)!r}")
    payloads = label.get("payloads")
    if not isinstance(payloads, list) or len(payloads) > MAX_STEPS or any(p.get("kind") not in STEP_KINDS for p in payloads):
        raise ValueError("payloads is not 0 to 3 known steps")
    if not isinstance(label.get("needs_human"), bool) or not label.get("why"):
        raise ValueError("needs_human or why is wrong")
    label["ambiguous"] = bool(label.get("ambiguous", False))
    label["steps"] = [payload["kind"] for payload in payloads]
    return {key: label[key] for key in ("status", "needs_human", "answer_class", "risk", "priority_hint", "steps",
                                        "ambiguous", "why", "payloads", "priority")}


def draft_label(brief: str, system: str, tries: int = 2) -> dict:
    """One model call for one stop brief. A reply that fails `parse` gets one more try."""
    error: Exception | None = None
    for _ in range(tries):
        reply = litellm.completion(
            model=config.reflection_model(), api_key=config.reflection_key(), api_base=config.reflection_base_url(),
            temperature=config.reflection_temperature(), max_tokens=MAX_TOKENS, timeout=300,
            messages=[{"role": "system", "content": system}, {"role": "user", "content": brief}])
        try:
            return parse(reply.choices[0].message.content or "")
        except (ValueError, KeyError, AttributeError) as exc:
            error = exc
    raise ValueError(f"no valid label after {tries} tries: {error}")


def draft_labels(briefs: dict[tuple[str, int], str]) -> dict:
    """Draft one label for each (short session id, stop number). Return the labels document."""
    system = system_prompt()
    keys = sorted(briefs)
    with ThreadPoolExecutor(THREADS) as pool:
        labels = list(pool.map(lambda key: draft_label(briefs[key], system), keys))
    sessions: dict[str, dict] = {}
    for (session, number), label in zip(keys, labels):
        sessions.setdefault(session, {"stops": {}})["stops"][f"{number:03d}"] = label
    return {"sessions": sessions}
