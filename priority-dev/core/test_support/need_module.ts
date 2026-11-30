// RED support: loads one module of the core at run time. A module that GREEN has not written yet
// fails on an assertion that names the module, not on an import error that hides every other test of the file.
import assert from 'node:assert/strict'

export async function needModule<T>(name: string, load: () => Promise<T>): Promise<T> {
  let loaded: T | undefined
  try {
    loaded = await load()
  } catch (error) {
    assert.fail(`the module ${name} must exist and load: ${String(error)}`)
  }
  return loaded as T
}
