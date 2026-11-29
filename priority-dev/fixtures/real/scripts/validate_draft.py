"""Check draft reference files. Run: uv run --project priority-dev python priority-dev/fixtures/real/scripts/validate_draft.py <files>"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'src'))
from pydantic import TypeAdapter, ValidationError
from priority.evaluation.labels import LABEL_FIELDS, PRIORITIES
import priority.interpreter.steps as M
ta = TypeAdapter(M.Step); bad = 0
for f in sys.argv[1:]:
    errs = []; d = json.loads(Path(f).read_text())
    for field in LABEL_FIELDS:
        if field not in d or d[field] in (None, ''): errs.append(f'missing {field}')
    if d.get('priority') not in PRIORITIES: errs.append('priority must be P1, P2 or P3')
    pay = d.get('payloads')
    if not isinstance(pay, list) or not 1 <= len(pay) <= 3: errs.append('payloads must be a list of 1 to 3 steps')
    else:
        for i, st in enumerate(pay):
            try: ta.validate_python(st)
            except ValidationError as e: errs.append(f'step {i}: ' + '; '.join(f"{'.'.join(map(str, x['loc'][-3:]))}: {x['type']}" for x in e.errors()[:3]))
            if st.get('kind') == 'ask_human':
                for q in (st.get('detail') or {}).get('questions', []):
                    if not q.get('agent_recommendation'): errs.append('ask_human question with a null agent_recommendation')
        kinds = [s.get('kind') for s in pay if isinstance(s, dict)]
        if [x if isinstance(x, str) else x[0] for x in d.get('steps', [])] != kinds: errs.append(f"steps {d.get('steps')} must list the kinds {kinds}")
    if d.get('confirmed_by') != 'draft': errs.append("confirmed_by must be 'draft'")
    print(('OK   ' if not errs else 'FAIL ') + Path(f).name + ('' if not errs else ' :: ' + ' | '.join(errs))); bad += bool(errs)
sys.exit(1 if bad else 0)
