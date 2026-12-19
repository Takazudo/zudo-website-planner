import type { AppConfig } from "../config/index.js";
import type { PlannerProject } from "../model/index.js";

export type PlannerEnvironment = "local" | "published";

export interface IconEntry {
  /** Japanese label from the zudo-icons catalog. */
  label: string;
  /** Lower-case search terms (English label and aliases). */
  terms: string;
  /** Trusted SVG markup generated from the installed zudo-icons package at build time. */
  svg: string;
}

export interface IconCatalog {
  family: string;
  icons: Record<string, IconEntry>;
}

export interface BootProject {
  file: string;
  project: PlannerProject;
}

/** Data the page embeds in #zwp-boot for the client application. */
export interface BootData {
  environment: PlannerEnvironment;
  config: AppConfig;
  icons: IconCatalog;
  /** Interface glyphs (always the rounded zudo-icons family), keyed by subject id. */
  uiIcons: Record<string, string>;
  /** Projects baked into published output. Local mode loads projects from the dev API instead. */
  projects: BootProject[];
}

export const BOOT_ELEMENT_ID = "zwp-boot";

export function readBootData(doc: Document = document): BootData {
  const element = doc.getElementById(BOOT_ELEMENT_ID);
  if (!element?.textContent) throw new Error("起動データが見つかりません。");
  return JSON.parse(element.textContent) as BootData;
}

/**
 * Serializes boot data for a <script type="application/json"> element without
 * letting the payload close the element or collide with island markers.
 */
export function serializeBootData(data: BootData): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/data-zfb-island|zr:1:/gi, (marker) => `\\u${marker.charCodeAt(0).toString(16).padStart(4, "0")}${marker.slice(1)}`);
}
