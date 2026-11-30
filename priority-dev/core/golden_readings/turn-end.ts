// A golden reading: the stop, the selection, the mark, and the card and draft that it must give.
// Written by hand. Plain data with no import, so a host test runs it in any engine.
export default {
  "reading": {
    "n": 3,
    "sessionId": "S-golden",
    "at": "2026-11-20T03:14:00.000Z",
    "repo": "/work/app",
    "program": "probes/programs/d1.json",
    "brief": "digest-current",
    "state": "done",
    "result": {
      "status": "waiting_answer",
      "needs_human": true,
      "priority": "P1",
      "steps": [
        { "kind": "reply", "text": "Run the migration before the tests." },
        { "kind": "continue_until", "goal": "tests pass", "proof": { "kind": "agent_shows", "command": "npm test", "show": "" }, "max_turns": 5, "max_minutes": 20 },
        {
          "kind": "ask_human",
          "why_escalated": "",
          "detail": {
            "role": "decide",
            "questions": [
              { "ask": "Which store keeps the marks?", "options": [{ "label": "$.store", "detail": "" }, { "label": "a JSONL file", "detail": "" }], "multi_select": false, "free_text": true, "helps": [] }
            ]
          }
        }
      ],
      "abstain": null
    },
    "digest": {
      "ran": "The agent changed the reader and ran the tests.",
      "result": "Two tests fail on the store key.",
      "open_items": ["Which store keeps the marks?"],
      "decisions": []
    },
    "ms": 4210,
    "stop_kind": "turn_end",
    "host": "claude-code",
    "dialect": "claude-code",
    "score_holds": true
  },
  "act": { "n": 3, "steps": [0, 2], "picks": { "2.0": ["$.store"] }, "other": {}, "summaryClosed": false, "open": null, "notice": "" },
  "mark": { "verdict": "right", "note": "", "at": "2026-11-20T03:20:00.000Z" },
  "live": true,
  "expected": {
    "card": {
      "n": 3,
      "at": "2026-11-20T03:14:00.000Z",
      "state": "done",
      "head": { "status": "Waits for your answer", "priority": "P1 High", "needsYou": true, "scoreTag": null, "abstain": null },
      "digest": { "ran": "The agent changed the reader and ran the tests.", "result": "Two tests fail on the store key.", "openItems": ["Which store keeps the marks?"] },
      "steps": [
        { "i": 0, "no": 1, "kind": "reply", "text": "Reply", "selected": true, "sendable": true },
        { "i": 1, "no": 2, "kind": "continue_until", "text": "Continue until: tests pass (5 turns, 20 min)", "selected": false, "sendable": true },
        { "i": 2, "no": 3, "kind": "ask_human", "text": "You decide", "selected": true, "sendable": true }
      ],
      "draft": { "text": "Run the migration before the tests.\n\nWhich store keeps the marks? → $.store", "steps": [0, 2] },
      "keys": [
        { "key": "s", "label": "Send", "enabled": true },
        { "key": "e", "label": "Edit", "enabled": true },
        { "key": "r", "label": "Right ✓", "enabled": true },
        { "key": "w", "label": "Wrong", "enabled": true },
        { "key": "m", "label": "Hide summary", "enabled": true }
      ]
    },
    "draft": { "text": "Run the migration before the tests.\n\nWhich store keeps the marks? → $.store", "steps": [0, 2] }
  }
}
