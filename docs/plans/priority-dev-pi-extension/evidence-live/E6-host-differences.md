# E6 host differences (OMP 19.3.0, live run 2026-12-02)

Found in the slice 12 OMP live test, confirmed in the OMP 19.3.0 binary (`ui.custom` implementation).

| Fact | Pi 1.6.0 | OMP 19.3.0 |
|---|---|---|
| `ctx.ui.custom(c, { overlay: true, overlayOptions })` | Non-modal overlay; honours `anchor`, `width`, `nonCapturing` | Modal overlay through `shell.overlays.show`: takes the keyboard focus, ignores `overlayOptions` (draws full width under the editor) |
| Overlay handle | `focus()`, `unfocus()`, `hide()` | `closed`, `close()`, `isFocused()` only |
| Effect on the reader | Pane at the right, editor keeps the keys | `/priority-on` opens a modal that swallows every key; `esc` throws `reader.handle?.unfocus is not a function`; the user cannot type a prompt |

Consequence (epic E6 fact table, row 2): in OMP the reader shows its live state through the widget surface (`ctx.ui.setWidget`), and opens the card as a modal overlay only on demand (the focus key or `/priority-pane`); `esc` closes it with `close()`. Captures: `omp-attempt-1/`.

## Focus key (live run 2026-12-02, attempt 2)

OMP 19.3.0 binds `alt+shift+p` to its built-in "Toggle plan mode" (`app.plan.toggle`) and drops an extension shortcut that clashes with a built-in ("Extension shortcut conflicts with built-in shortcut"). The OMP focus key moves to `alt+shift+r`, which no OMP 19.3.0 default uses. `alt+p` (task-model picker) was already taken. `/priority-pane` opens the card in both hosts.
