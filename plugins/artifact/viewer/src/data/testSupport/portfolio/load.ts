import { expect } from "vitest";

export async function loadModule<T>(fromSrc: string): Promise<T> {
  try {
    return (await import(/* @vite-ignore */ `../../../${fromSrc}`)) as T;
  } catch (error) {
    return expect.fail(`The module src/${fromSrc} does not load: ${error instanceof Error ? error.message : String(error)}`);
  }
}
