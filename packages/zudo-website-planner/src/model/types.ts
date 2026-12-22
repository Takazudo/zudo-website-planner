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

/** Colors a mark can have. Orange is left out because the planner uses it for the selection. */
export const MARK_COLORS = ["red", "yellow", "green", "teal", "blue", "purple", "pink", "gray"] as const;
export type MarkColor = (typeof MARK_COLORS)[number];

/** A color mark: a color and the meaning the project gives it. */
export interface MarkDefinition {
  id: string;
  color: MarkColor;
  label: string;
}

export interface ProjectSettings {
  allowUnknown?: boolean;
  properties?: PropertyDefinition[];
  /** The legend, in display order. */
  marks?: MarkDefinition[];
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
  /** Ids of the marks on this page, defined in settings.marks. */
  marks?: string[];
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
  /** Ids of the marks on the collection itself, defined in settings.marks. */
  marks?: string[];
  /** Members in display order. May be empty. */
  pages: CollectionPage[];
}

export interface PlannerProject {
  version: 2;
  name: string;
  /** Markdown note about the project as a whole. */
  body?: string;
  settings?: ProjectSettings;
  root: PlannerNode;
}

/** Top-level fields that the editor can change and that a change set reports. */
export type ProjectFieldValues = Partial<Pick<PlannerProject, "body" | "settings">>;

/** Fields of a page that the editor can change and that a change set reports. */
export const EDITABLE_PAGE_FIELDS = ["props", "body", "icon", "marks"] as const;
export type EditablePageField = (typeof EDITABLE_PAGE_FIELDS)[number];
export type PageFieldValues = Partial<Pick<PlannerNode, EditablePageField>>;

/** Fields of a collection that the editor can change and that a change set reports. */
export const EDITABLE_COLLECTION_FIELDS = ["marks"] as const;
export type EditableCollectionField = (typeof EDITABLE_COLLECTION_FIELDS)[number];
export type CollectionFieldValues = Partial<Pick<PlannerCollection, EditableCollectionField>>;

export interface PageChange {
  id: string;
  path: string;
  before: PageFieldValues;
  after: PageFieldValues;
}

export interface CollectionChange {
  id: string;
  before: CollectionFieldValues;
  after: CollectionFieldValues;
}

export interface ChangeSet {
  format: "zudo-website-planner/changes-v1";
  project: string;
  /** Holds only the project fields that changed, so settings is absent when only the note did. */
  projectChanges?: { before: ProjectFieldValues; after: ProjectFieldValues };
  pages: PageChange[];
  /** Changes to collections themselves. Present only when there is at least one. */
  collections?: CollectionChange[];
}
