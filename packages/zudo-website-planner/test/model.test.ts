import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";
import {
  applyPagePatches,
  applySettingsChange,
  changeSetInstructions,
  createChangeSet,
  findNode,
  parseProject,
  collectProjectProblems,
  ProjectValidationError,
  removePropertyValues,
  serializeProject,
  undefinedPropertyKeys,
  upgradeProject,
  validateProject,
  type PlannerProject,
} from "../src/model/index.js";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const schema = JSON.parse(readFileSync(new URL("../schema/sitemap.schema.json", import.meta.url), "utf8"));
const ajv = new Ajv2020({ allErrors: true, strict: false });
const matchesSchema = ajv.compile(schema);

describe("validateProject", () => {
  it("accepts the supplied samples", () => {
    expect(validateProject(fixture("zzmod.json")).pageCount).toBe(25);
    expect(validateProject(fixture("guides.json")).pageCount).toBe(10);
    expect(validateProject(fixture("minimal.json")).pageCount).toBe(2);
    expect(validateProject(fixture("edited.json")).pageCount).toBe(25);
  });

  it("rejects an unknown key in a strict project", () => {
    expect(() => validateProject(fixture("invalid-strict.json"))).toThrow(/未定義のキー/);
  });

  it("enforces typed, required and duplicate property rules", () => {
    const demo = upgradeProject({
      version: 1,
      name: "Site",
      root: { id: "a", title: "Root", path: "/", body: "memo", summary: "summary", type: "page", sections: ["Intro"] },
    }) as PlannerProject;
    expect(validateProject(demo).pageCount).toBe(1);
    expect(demo.root.body).toMatch(/summary[\s\S]*Intro[\s\S]*memo/);
    expect(demo.root.props?.[0]).toEqual({ key: "type", value: "page" });
    const props = (demo.root.props = [
      { key: "キーワード", value: ["foo", 1, false] },
      { key: "__proto__", value: { deep: "value" } },
      { key: "status", value: false },
    ]);
    expect(validateProject(demo).pageCount).toBe(1);
    demo.settings = { properties: [{ key: "status", type: "boolean", required: true }] };
    expect(validateProject(demo).pageCount).toBe(1);
    demo.settings.allowUnknown = false;
    expect(() => validateProject(demo)).toThrow(/未定義/);
    demo.settings.allowUnknown = true;
    props.push({ ...props[0] });
    expect(() => validateProject(demo)).toThrow(/重複/);
    props.pop();
    props.pop();
    expect(() => validateProject(demo)).toThrow(/必須/);
    demo.settings.properties![0].type = "url";
    props.push({ key: "status", value: "data:text/plain,hi" as never });
    expect(() => validateProject(demo)).toThrow(/URL/);
    props.at(-1)!.value = "javascript:alert(1)" as never;
    expect(() => validateProject(demo)).toThrow(/URL/);
    props.at(-1)!.value = "https://user:pw@example.org/" as never;
    expect(() => validateProject(demo)).toThrow(/URL/);
    props.at(-1)!.value = "https://example.org/preview" as never;
    expect(validateProject(demo).pageCount).toBe(1);
    demo.settings.properties![0] = { key: "status", type: "select", options: ["Ready"], required: true };
    expect(() => validateProject(demo)).toThrow(/選択肢/);
    props.at(-1)!.value = "Ready" as never;
    expect(validateProject(demo).pageCount).toBe(1);
    demo.settings.properties![0] = { key: "status", type: "number", required: true };
    props.at(-1)!.value = 0 as never;
    expect(validateProject(demo).pageCount).toBe(1);
    props.at(-1)!.value = "  " as never;
    expect(() => validateProject(demo)).toThrow(/必須/);
  });

  it("rejects structural problems", () => {
    const base = fixture("minimal.json");
    const cases: [string, (p: any) => void, RegExp][] = [
      ["dup id", (p) => (p.root.children[0].id = "index"), /id が重複/],
      ["dup path", (p) => (p.root.children[0].path = "/"), /path が重複/],
      ["bad id", (p) => (p.root.children[0].id = "a b"), /id は/],
      ["bad path", (p) => (p.root.children[0].path = "//evil"), /path は/],
      ["svg icon", (p) => (p.root.icon = "<svg>"), /icon/],
      ["unknown field", (p) => (p.root.status = "x"), /props に入れて/],
      ["missing title", (p) => (p.root.title = " "), /title/],
      ["bad version", (p) => (p.version = 3), /version/],
    ];
    for (const [, mutate, error] of cases) {
      const copy = structuredClone(base);
      mutate(copy);
      expect(() => validateProject(copy)).toThrow(error);
    }
  });

  it("collects every problem, starting with the one that validateProject throws", () => {
    const project = {
      version: 2,
      root: { id: "a", title: "A", path: "/", children: [3, { id: "a", title: "B", path: "/" }, { id: "a", title: "C", path: "/c" }] },
    };
    const problems = collectProjectProblems(project);
    expect(problems).toEqual([
      { message: "version: 2、name、root が必要です。", where: ["name"] },
      { message: "root.children[0] の id は半角英数字・ハイフン・_ で指定してください。", where: ["root.children[0]"] },
      { message: "id が重複しています → a", where: ["root", "root.children[1]", "root.children[2]"] },
      { message: "path が重複しています → /", where: ["root", "root.children[1]"] },
    ]);
    expect(() => validateProject(project)).toThrow(problems[0]!.message);
    expect(collectProjectProblems(fixture("zzmod.json"))).toEqual([]);
  });

  it("leaves out problems that only follow from another one", () => {
    const page = { id: "a", title: "A", path: "/", props: [{ key: "s", value: 1 }], marks: ["m"] };
    const messages = (value: unknown) => collectProjectProblems(value).map((problem) => problem.message);
    expect(messages({ version: 2, name: "x", settings: { properties: {}, marks: {} }, root: page })).toEqual([
      "settings.properties は配列にしてください。",
      "settings.marks は配列にしてください。",
    ]);
    expect(messages({ version: 2, name: "x", settings: { properties: [{ key: "s", type: "txt" }], marks: [] }, root: page })).toEqual([
      "s の型を選んでください。",
      "A (a) の marks にある m は settings.marks に定義されていません。",
    ]);
    expect(messages({ version: 3, name: "x", root: {} })).toHaveLength(1);
    const required = { properties: [{ key: "s", type: "text", required: true }] };
    expect(messages({ version: 2, name: "x", settings: required, root: { ...page, marks: [], props: [{ kye: "s", value: "" }] } })).toEqual(
      ["A (a) — 各項目にキーと値が必要です。"],
    );
  });

  it("reports each limit once however many nodes are over it", () => {
    const nest = (depth: number, id: string): object => ({
      id: id + depth,
      title: "T",
      path: "/" + id + depth,
      children: depth > 1 ? [nest(depth - 1, id)] : [],
    });
    const wide = Array.from({ length: 520 }, (_, i) => ({ id: "p" + i, title: "P", path: "/p" + i }));
    const root = { id: "r", title: "R", path: "/", children: [nest(13, "x"), nest(12, "y"), ...wide] };
    const problems = collectProjectProblems({ version: 2, name: "x", root });
    expect(problems.map(({ message, where }) => [message, where.length])).toEqual([
      ["500ページ、12階層までです。", 2],
      ["500ページ、12階層までです。", 1],
    ]);
  });

  it("enforces the 500 page and 12 level limits", () => {
    const deep = { version: 2, name: "x", root: { id: "n0", title: "0", path: "/0" } } as any;
    let node = deep.root;
    for (let i = 1; i < 12; i++) ((node = node.children = [{ id: "n" + i, title: String(i), path: "/" + i }]), (node = node[0]));
    expect(validateProject(deep).depth).toBe(12);
    node.children = [{ id: "n12", title: "12", path: "/12" }];
    expect(() => validateProject(deep)).toThrow(/12階層/);
    const wide = { version: 2, name: "x", root: { id: "r", title: "r", path: "/", children: [] as any[] } };
    for (let i = 0; i < 499; i++) wide.root.children.push({ id: "p" + i, title: "p", path: "/p" + i });
    expect(validateProject(wide).pageCount).toBe(500);
    wide.root.children.push({ id: "over", title: "o", path: "/over" });
    expect(() => validateProject(wide)).toThrow(/500ページ/);
  });

  it("rejects property keys with line breaks like the JSON Schema pattern", () => {
    const project = fixture("zzmod.json");
    findNode(project.root, "products")!.props = [{ key: "a\nb", value: "x" }];
    expect(() => validateProject(project)).toThrow();
  });
});

describe("JSON Schema", () => {
  it("agrees with the runtime validator on structural fixtures", () => {
    for (const name of ["zzmod.json", "guides.json", "minimal.json", "edited.json", "invalid-strict.json"])
      expect(matchesSchema(fixture(name)), name).toBe(true);
    const bad = fixture("minimal.json");
    bad.root.extra = 1;
    expect(matchesSchema(bad)).toBe(false);
    const icon = fixture("minimal.json");
    icon.root.icon = "<svg/>";
    expect(matchesSchema(icon)).toBe(false);
    const select = fixture("minimal.json");
    select.settings = { properties: [{ key: "s", type: "select" }] };
    expect(matchesSchema(select)).toBe(false);
    expect(() => validateProject(select)).toThrow();
  });
});

describe("serialization", () => {
  it("round-trips values and JSON types", () => {
    const project = fixture("edited.json");
    const text = serializeProject(project);
    expect(parseProject(text)).toEqual(project);
    expect(serializeProject(parseProject(text))).toBe(text);
    const products = findNode(parseProject(text).root, "products")!;
    expect(products.props?.find((p) => p.key === "extra")?.value).toEqual({ items: [false, null, 0] });
  });
});

describe("change sets", () => {
  it("reproduces the supplied expected changes", () => {
    expect(createChangeSet(fixture("zzmod.json"), fixture("edited.json"))).toEqual(fixture("expected-changes.json"));
  });

  it("represents removals, reverts and settings", () => {
    const base: PlannerProject = fixture("zzmod.json");
    expect(createChangeSet(base, structuredClone(base)).pages).toEqual([]);
    const without = applyPagePatches(base, [{ id: "products", icon: null }]);
    const page = createChangeSet(base, without).pages[0];
    expect(page).toEqual({ id: "products", path: "/products/", before: { icon: "package" }, after: {} });
    const reverted = applyPagePatches(without, [{ id: "products", icon: "package" }]);
    expect(createChangeSet(base, reverted).pages).toEqual([]);
    const combined = applyPagePatches(base, [{ id: "products", icon: "synth", body: "x" }]);
    expect(createChangeSet(base, combined).pages).toHaveLength(1);
    const relabeled = applySettingsChange(base, {
      ...base.settings,
      properties: base.settings!.properties!.map((d, i) => (i === 0 ? { ...d, label: "種別" } : d)),
    });
    const settingsChange = createChangeSet(base, relabeled).projectChanges!;
    expect(settingsChange.before.settings).toEqual(base.settings);
    expect(settingsChange.after.settings?.properties?.[0].label).toBe("種別");
    const text = changeSetInstructions(createChangeSet(base, combined));
    expect(JSON.parse(text.slice(text.indexOf("\n{") + 1))).toEqual(createChangeSet(base, combined));
  });
});

describe("edits and schema changes", () => {
  it("rejects invalid edits without mutating the source", () => {
    const base: PlannerProject = fixture("zzmod.json");
    const snapshot = serializeProject(base);
    for (const patch of [
      { id: "products", icon: "<svg>" },
      { id: "missing", body: "x" },
      {
        id: "products",
        props: [
          { key: "a", value: 1 },
          { key: "a", value: 2 },
        ],
      },
      { id: "products", path: "/x" },
    ] as any[])
      expect(() => applyPagePatches(base, [patch])).toThrow(ProjectValidationError);
    expect(serializeProject(base)).toBe(snapshot);
  });

  it("migrates renamed keys and keeps removed definitions' values", () => {
    const base: PlannerProject = fixture("zzmod.json");
    const defs = base.settings!.properties!;
    const renamed = applySettingsChange(
      base,
      { ...base.settings, properties: defs.map((d) => (d.key === "status" ? { ...d, key: "state" } : d)) },
      { renames: { status: "state" } },
    );
    const products = findNode(renamed.root, "products")!;
    expect(products.props?.map((p) => p.key)).toEqual(["pageType", "state", "prototypeUrl"]);
    const removed = applySettingsChange(base, { ...base.settings, properties: defs.filter((d) => d.key !== "status") });
    expect(findNode(removed.root, "products")!.props?.some((p) => p.key === "status")).toBe(true);
    const strictSettings = { allowUnknown: false, properties: defs.filter((d) => d.key !== "status") };
    expect(() => applySettingsChange(base, strictSettings)).toThrow(/未定義/);
    expect(undefinedPropertyKeys(base, strictSettings).has("status")).toBe(true);
    const resolved = applySettingsChange(removePropertyValues(base, ["status"]), strictSettings);
    expect(validateProject(resolved).pageCount).toBe(25);
  });
});
