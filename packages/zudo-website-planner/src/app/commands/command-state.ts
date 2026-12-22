import { signal, type Signal } from "@takazudo/zfb/zudo-react";
import type { MarkColor } from "../../model/index.js";
import type { PlannerStore } from "../state/store.js";
import { readStored, writeStored } from "../state/storage.js";

/** One row of the palette. Its values are a snapshot, read each time the list is shown. */
export interface PaletteItem {
  id: string;
  name: string;
  /** Muted text after the name. */
  detail?: string;
  /** Words that also find the item, for example in English. */
  keywords?: string;
  /** An interface glyph. */
  icon?: string;
  /** A page's own icon. */
  nodeIcon?: string;
  markColor?: MarkColor;
  /** Shortcut label from ui/shortcuts.ts. */
  keys?: string;
  /** Set when the item cannot run now. It stays visible, dimmed, with this text. */
  disabledReason?: string;
  run?(): void;
  /** Opens a second list instead of running. */
  children?(): PaletteList;
}

/** A second list inside the palette. */
export interface PaletteList {
  title: string;
  placeholder: string;
  /** Rows for the typed text, and how many more match than are listed. */
  search(query: string): { items: readonly PaletteItem[]; more?: number };
}

/** Every command, in the order of the palette. A new command needs its id here and a source that provides it. */
export const COMMAND_GROUPS = [
  { label: "移動", terms: "go move", ids: ["go.page", "go.project", "go.search"] },
  {
    label: "マップ",
    terms: "map",
    ids: [
      "map.horizontal",
      "map.vertical",
      "map.fit",
      "map.zoom-in",
      "map.zoom-out",
      "map.zoom-reset",
      "map.unfold",
      "map.fold",
      "map.spread",
      "map.gather",
      "map.narrow",
      "map.widen",
      "map.paths",
      "map.short-names",
      "map.full-names",
    ],
  },
  {
    label: "表示",
    terms: "view",
    ids: [
      "view.tree",
      "view.details",
      "view.dock-float",
      "view.dock-right",
      "view.dock-bottom",
      "view.dock-minimized",
      "view.theme-light",
      "view.theme-dark",
      "view.theme-system",
    ],
  },
  {
    label: "編集",
    terms: "edit",
    ids: ["edit.read-mode", "edit.edit-mode", "edit.box", "edit.mark", "edit.clear", "edit.undo", "edit.redo"],
  },
  {
    label: "開く",
    terms: "open",
    ids: ["open.legend", "open.note", "open.changes", "open.data", "open.preferences", "open.fields", "open.about"],
  },
] as const;

export type CommandId = (typeof COMMAND_GROUPS)[number]["ids"][number];

/** A palette row that belongs to a group. A command that does not exist in this setup is not provided at all. */
export interface Command extends PaletteItem {
  id: CommandId;
}

export interface GroupedCommand extends Command {
  group: string;
}

export type CommandSource = () => readonly Command[];

export interface CommandState {
  /** Increments each time the palette opens; 0 means closed. */
  session: Signal<number>;
  /** Adds the commands of a mounted component. Returns the function that removes them. */
  register(source: CommandSource): () => void;
  /** The commands available now, in palette order. */
  list(): GroupedCommand[];
}

const states = new WeakMap<PlannerStore, CommandState>();

export function commandState(store: PlannerStore): CommandState {
  let state = states.get(store);
  if (!state) {
    const sources = signal<readonly CommandSource[]>([]);
    state = {
      session: signal(0),
      register(source) {
        sources.value = [...sources.value, source];
        return () => {
          sources.value = sources.value.filter((other) => other !== source);
        };
      },
      list() {
        const byId = new Map(sources.value.flatMap((source) => source()).map((command) => [command.id, command]));
        return COMMAND_GROUPS.flatMap(({ label, terms, ids }) =>
          ids.flatMap((id) => {
            const command = byId.get(id);
            return command ? [{ ...command, group: label, keywords: terms + " " + (command.keywords ?? "") }] : [];
          }),
        );
      },
    };
    states.set(store, state);
  }
  return state;
}

export const RECENT_COMMANDS_KEY = "recent-commands:v1";
export const RECENT_LIMIT = 5;

const readRecent = (): string[] => {
  const raw = readStored(RECENT_COMMANDS_KEY);
  return Array.isArray(raw) ? [...new Set(raw.filter((id): id is string => typeof id === "string"))] : [];
};

/** The commands used last, newest first. Stored ids that are unknown or not available now are left out. */
export function recentCommands<T extends { id: string }>(commands: readonly T[]): T[] {
  return readRecent()
    .flatMap((id) => commands.find((command) => command.id === id) ?? [])
    .slice(0, RECENT_LIMIT);
}

export function rememberCommand(id: string): void {
  writeStored(RECENT_COMMANDS_KEY, [id, ...readRecent().filter((other) => other !== id)].slice(0, RECENT_LIMIT));
}
