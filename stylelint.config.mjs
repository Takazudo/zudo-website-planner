const SKILL = "Rules: .claude/skills/l-design-system/SKILL.md";
const token = (group) => String.raw`var\(--zwp-${group}[\w-]*\)`;
const each = (part) => new RegExp(`^(?:${part})(?:\\s+(?:${part}))*$`);

// Raw lengths inside calc() are allowed only next to a token, for a border or an overhang.
const length = String.raw`0|auto|1px|-1px|${token("")}|calc\([^()]*(?:\([^()]*\)[^()]*)*var\(--zwp-[^()]*\)[^()]*(?:\([^()]*\)[^()]*)*\)`;
const spacing = [each(length)];
const radius = String.raw`0|${token("radius-")}|calc\(${token("radius-")} - 1px\)`;

const values = {
  "/^(padding|margin)/": spacing,
  "/^(grid-)?(row-|column-)?gap$/": spacing,
  "font-size": ["inherit", new RegExp(`^${token("text-")}$`)],
  "font-weight": ["inherit", new RegExp(`^${token("weight-")}$`)],
  "font-family": ["inherit", new RegExp(`^${token("font-")}$`)],
  font: ["inherit", new RegExp(String.raw`^(?:${token("weight-")}\s+)?${token("text-")}(?:\s*/\s*[\d.]+(?:px)?)?\s+${token("font-")}$`)],
  "box-shadow": ["none", new RegExp(String.raw`^${token("shadow-")}(?:,\s*${token("shadow-")})*$`)],
};

const useToken = (property, value) => {
  const group = property.startsWith("font")
    ? "--zwp-text-*, --zwp-weight-* and --zwp-font-*"
    : property === "box-shadow"
      ? "--zwp-shadow-*"
      : "--zwp-space-* or a named component token";
  return `Raw value "${value}" for ${property}: use ${group} from styles/tokens.css. ${SKILL}`;
};

/** @type {import("stylelint").Config} */
export default {
  reportNeedlessDisables: true,
  reportInvalidScopeDisables: true,
  reportDescriptionlessDisables: true,
  rules: {
    "color-named": "never",
    "declaration-property-value-disallowed-list": [
      { "/./": ["/--zwp-palette-/"] },
      { message: (property) => `Palette color in ${property}: use a semantic --zwp-color-* token. ${SKILL}` },
    ],
    "property-disallowed-list": [
      ["/radius$/"],
      {
        message: (property) =>
          `${property} outside styles/shape.css: the default corner is square, and only something you press is round. ${SKILL}`,
      },
    ],
    "declaration-property-value-allowed-list": [values, { message: useToken }],
  },
  overrides: [
    {
      files: ["**/styles/tokens.css"],
      rules: { "declaration-property-value-disallowed-list": null },
    },
    {
      files: ["**/styles/shape.css"],
      rules: {
        "property-disallowed-list": null,
        "declaration-property-value-allowed-list": [
          { ...values, "/radius$/": [each(radius)] },
          { message: (property, value) => `Raw value "${value}" for ${property}: use --zwp-radius-*. ${SKILL}` },
        ],
      },
    },
  ],
};
