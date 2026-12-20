export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export const PROPERTY_TYPES = ["text", "url", "select", "number", "boolean", "json"] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export interface PropertyDefinition {
  key: string;
  type: PropertyType;
  label?: string;
  options?: string[];
  required?: boolean;
}

export interface ProjectSettings {
  allowUnknown?: boolean;
  properties?: PropertyDefinition[];
}

export interface NodeProp {
  key: string;
  value: JsonValue;
}

export interface PlannerNode {
  id: string;
  title: string;
  path: string;
  label?: string;
  icon?: string;
  body?: string;
  props?: NodeProp[];
  children?: PlannerNode[];
  /** Groups of real pages drawn as one stacked node below this page, after its child pages. */
  collections?: PlannerCollection[];
}

/** A page that belongs to a collection: a canonical page record without its own children or collections. */
export type CollectionPage = Omit<PlannerNode, "children" | "collections">;

/**
 * A first-class group of real pages (for example the articles of a blog category). It is
 * drawn as one stacked map node; it is not a page itself, so it has no path and adds no page
 * to the count. Its members keep their own ids, paths, bodies and props.
 */
export interface PlannerCollection {
  id: string;
  title: string;
  label?: string;
  icon?: string;
  body?: string;
  /** Members in display order. May be empty. */
  pages: CollectionPage[];
}

export interface PlannerProject {
  version: 2;
  name: string;
  settings?: ProjectSettings;
  root: PlannerNode;
}

/** Fields of a page that the editor can change and that a change set reports. */
export const EDITABLE_PAGE_FIELDS = ["props", "body", "icon"] as const;
export type EditablePageField = (typeof EDITABLE_PAGE_FIELDS)[number];
export type PageFieldValues = Partial<Pick<PlannerNode, EditablePageField>>;

export interface PageChange {
  id: string;
  path: string;
  before: PageFieldValues;
  after: PageFieldValues;
}

export interface ChangeSet {
  format: "zudo-website-planner/changes-v1";
  project: string;
  projectChanges?: { before: { settings?: ProjectSettings }; after: { settings?: ProjectSettings } };
  pages: PageChange[];
}
