export interface DuplicateKey {
  /** JSON path of the object that holds the key, for example root.children[2]; empty for the top level. */
  path: string;
  key: string;
  line: number;
  column: number;
}

const WS = new Set([" ", "\t", "\n", "\r"]);

/**
 * Lists object keys that occur more than once in the same object. JSON.parse
 * silently keeps the last value, which would hide an authoring mistake.
 * Expects text that JSON.parse already accepted.
 */
export function findDuplicateKeys(text: string): DuplicateKey[] {
  const found: DuplicateKey[] = [];
  let i = 0;
  const skip = () => {
    while (i < text.length && WS.has(text[i])) i++;
  };
  const position = (offset: number) => {
    const before = text.slice(0, offset).split("\n");
    return { line: before.length, column: before[before.length - 1].length + 1 };
  };
  const readString = (): string => {
    const start = i;
    i++;
    while (text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    i++;
    return JSON.parse(text.slice(start, i)) as string;
  };
  const child = (path: string, key: string) =>
    /^[A-Za-z_$][\w$]*$/.test(key) ? (path ? `${path}.${key}` : key) : `${path}[${JSON.stringify(key)}]`;
  const value = (path: string): void => {
    skip();
    const c = text[i];
    if (c === "{") {
      i++;
      const keys = new Set<string>();
      skip();
      if (text[i] === "}") {
        i++;
        return;
      }
      for (;;) {
        skip();
        const at = i;
        const key = readString();
        if (keys.has(key)) found.push({ path, key, ...position(at) });
        keys.add(key);
        skip();
        i++; // colon
        value(child(path, key));
        skip();
        if (text[i++] === "}") return;
      }
    }
    if (c === "[") {
      i++;
      skip();
      if (text[i] === "]") {
        i++;
        return;
      }
      for (let index = 0; ; index++) {
        value(`${path}[${index}]`);
        skip();
        if (text[i++] === "]") return;
      }
    }
    if (c === '"') {
      readString();
      return;
    }
    while (i < text.length && !WS.has(text[i]) && text[i] !== "," && text[i] !== "}" && text[i] !== "]") i++;
  };
  value("");
  return found;
}
