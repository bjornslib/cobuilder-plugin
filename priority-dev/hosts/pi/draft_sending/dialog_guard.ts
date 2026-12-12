// Marks the dialogs that the pane opens itself (a note, an Other answer). Pi takes the focus from the pane for such a dialog,
// and the pane must not clear Pi's overlay focus restore then, or the focus would go to the editor when the dialog closes.
export type DialogGuard = { open: number }

export const newDialogGuard = (): DialogGuard => ({ open: 0 })

// Runs a dialog with the mark set. The mark clears when the dialog ends, however it ends.
export async function inDialog<T>(guard: DialogGuard | undefined, run: () => Promise<T>): Promise<T> {
  if (guard) guard.open++
  try {
    return await run()
  } finally {
    if (guard) guard.open--
  }
}
