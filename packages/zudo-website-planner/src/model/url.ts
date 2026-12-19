const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

/** Absolute http(s) URL without credentials, whitespace or backslashes. */
export function isSafeHttpUrl(value: unknown): value is string {
  if (!isText(value) || !/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}
