/** localStorage access that tolerates blocked or unavailable storage. */
export const STORAGE_PREFIX = "zudo-website-planner:";

export function readStored(key: string): unknown {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_PREFIX + key);
    return raw == null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function writeStored(key: string, value: unknown): boolean {
  try {
    if (value === undefined) globalThis.localStorage?.removeItem(STORAGE_PREFIX + key);
    else globalThis.localStorage?.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
    return Boolean(globalThis.localStorage);
  } catch {
    return false;
  }
}
