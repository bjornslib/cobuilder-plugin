"""The input guards of a public function, for the validation-drift events of drift.py.

A guard is a top-level statement of a function body. It is an assert, or an if statement
whose body is one raise and that has no else. A guard gives the source text of its test,
and each isinstance call in the test gives its own text. A guard inside another block is
not read. The module uses ast and the standard library only.
"""
from __future__ import annotations

import ast


def guard_texts(node: ast.FunctionDef | ast.AsyncFunctionDef) -> frozenset[str]:
    """Return the text of each guard test of a function, and of each isinstance call in one."""
    texts: set[str] = set()
    for stmt in node.body:
        test = _guard_test(stmt)
        if test is not None:
            texts.add(ast.unparse(test))
            texts.update(ast.unparse(call) for call in _isinstance_calls(test))
    return frozenset(texts)


def _guard_test(stmt: ast.stmt) -> ast.expr | None:
    """Return the test of a guard statement, or None when the statement is no guard."""
    if isinstance(stmt, ast.Assert):
        return stmt.test
    if isinstance(stmt, ast.If) and not stmt.orelse and _raises_only(stmt.body):
        return stmt.test
    return None


def _raises_only(body: list[ast.stmt]) -> bool:
    """Return True when a block holds one statement, and that statement is a raise."""
    return len(body) == 1 and isinstance(body[0], ast.Raise)


def _isinstance_calls(test: ast.expr) -> list[ast.Call]:
    """Return each call of the isinstance built-in inside a guard test."""
    return [
        part for part in ast.walk(test)
        if isinstance(part, ast.Call) and isinstance(part.func, ast.Name) and part.func.id == "isinstance"
    ]
