import { displayLabel } from "../../model/index.js";
import { detailsState, openDialog } from "../details/details-state.js";
import { mapState } from "../map/map-state.js";
import { marksState } from "../marks/marks-state.js";
import { requestProjectSwitch } from "../shell/switch-project.js";
import type { PlannerStore } from "../state/store.js";
import { searchTree, treeState } from "../tree/tree-state.js";
import { SHORTCUTS } from "../ui/shortcuts.js";
import type { Command, PaletteItem, PaletteList } from "./command-state.js";
import { matchItems } from "./match.js";

/** Reason of a choice that is already in effect. */
export const CURRENT = "現在の設定です";
export const NEEDS_EDIT_MODE = "編集モードで使えます";

/** Pages one list mounts at once. */
export const PAGE_LIST_LIMIT = 50;

const PLAIN_CLICK = { shiftKey: false, metaKey: false, ctrlKey: false };

function pageList(store: PlannerStore): PaletteList {
  const pick = (id: string) => () => marksState(store).pick(id, PLAIN_CLICK);
  const pageItem = (id: string): PaletteItem => {
    const { node } = store.index.value.get(id)!;
    return { id, name: displayLabel(node), detail: node.path, nodeIcon: node.icon, run: pick(id) };
  };
  return {
    title: "ページへ移動",
    placeholder: "名前・URLで検索",
    search(query) {
      const all = query.trim()
        ? searchTree(store.project.value.root, query.normalize("NFKC")).map((match) =>
            match.kind === "page" ? match.node.id : match.collection.id,
          )
        : [...store.index.value.keys()];
      const items = all.slice(0, PAGE_LIST_LIMIT).map((id) => {
        const group = store.collections.value.get(id);
        return group ? { id, name: displayLabel(group.collection), detail: "コレクション", icon: "layers", run: pick(id) } : pageItem(id);
      });
      return { items, more: all.length - items.length };
    },
  };
}

function projectList(store: PlannerStore): PaletteList {
  return {
    title: "プロジェクトを切り替え",
    placeholder: "プロジェクト名で検索",
    search: (query) => ({
      items: matchItems(
        store.projects.value.map(({ file, current }) => ({
          id: file,
          name: current.name,
          icon: "sitemap",
          keywords: file,
          disabledReason: file === store.activeFile.value ? "表示中のプロジェクトです" : undefined,
          run: () => void requestProjectSwitch(store, file),
        })),
        query,
      ),
    }),
  };
}

function markList(store: PlannerStore): PaletteList {
  const marks = marksState(store);
  const targets = store.selection.value;
  return {
    title: "マークを付ける / 外す（" + marks.countText(targets) + "）",
    placeholder: "マークの名前で検索",
    search: (query) => ({
      items: matchItems(
        marks.legend.value.map(({ id, label, color }, index) => ({
          id,
          name: label + (marks.presence(id, targets) === "true" ? "を外す" : "を付ける"),
          markColor: color,
          keys: index < 8 ? String(index + 1) : undefined,
          run: () => marks.toggleMark(id, targets),
        })),
        query,
      ),
    }),
  };
}

/** Commands that act on shared state. Commands that need a component, such as zooming, come from that component. */
export function plannerCommands(store: PlannerStore): Command[] {
  const map = mapState(store);
  const tree = treeState(store);
  const marks = marksState(store);
  const editing = store.canEdit.value;
  const view = map.view.value;
  const editOnly = (reason?: string | false) => (editing ? reason || undefined : NEEDS_EDIT_MODE);

  const commands: Command[] = [
    {
      id: "go.page",
      name: "ページへ移動…",
      icon: "search",
      keywords: "go to page open jump url 検索 開く",
      children: () => pageList(store),
    },
    {
      id: "map.horizontal",
      name: "横型レイアウト",
      icon: "layout-horizontal",
      keywords: "horizontal layout よこ 切り替え",
      disabledReason: map.orientation.value === "horizontal" ? CURRENT : undefined,
      run: () => (map.orientation.value = "horizontal"),
    },
    {
      id: "map.vertical",
      name: "縦型レイアウト",
      icon: "layout-vertical",
      keywords: "vertical layout たて 切り替え",
      disabledReason: map.orientation.value === "vertical" ? CURRENT : undefined,
      run: () => (map.orientation.value = "vertical"),
    },
    {
      id: "map.widen",
      name: "絞り込みを解除",
      icon: "sitemap",
      keywords: "show all clear scope widen filter ツリー全体",
      disabledReason: tree.narrowed.value ? undefined : "絞り込んでいません",
      run: () => tree.setScope(null),
    },
    {
      id: "map.paths",
      name: view.paths ? "URLパスを非表示" : "URLパスを表示",
      icon: "link",
      keywords: "toggle url path show hide",
      run: () => map.setView({ paths: !view.paths }),
    },
    {
      id: "map.short-names",
      name: "短い名前で表示",
      icon: "type",
      keywords: "short name label title ページ名",
      disabledReason: view.full ? undefined : CURRENT,
      run: () => map.setView({ full: false }),
    },
    {
      id: "map.full-names",
      name: "正式タイトルで表示",
      icon: "type",
      keywords: "full formal title name ページ名",
      disabledReason: view.full ? CURRENT : undefined,
      run: () => map.setView({ full: true }),
    },
    {
      id: "view.tree",
      name: store.leftOpen.value ? "サイトツリーを閉じる" : "サイトツリーを開く",
      icon: "panel-left",
      keywords: "toggle site tree sidebar show hide 表示切替",
      run: () => (store.leftOpen.value = !store.leftOpen.value),
    },
    {
      id: "view.details",
      name: store.rightOpen.value ? "ページ詳細を閉じる" : "ページ詳細を開く",
      icon: "panel-right",
      keywords: "toggle page details panel show hide 表示切替",
      run: () => (store.rightOpen.value = !store.rightOpen.value),
    },
    { id: "open.legend", name: "凡例", icon: "list", keywords: "legend marks colors マーク 色", run: () => marks.openLegend() },
    {
      id: "open.note",
      name: "プロジェクトノート",
      icon: "notebook",
      keywords: "project note memo todo メモ",
      run: () => openDialog(detailsState(store).projectNote),
    },
  ];
  if (store.projects.value.length > 1)
    commands.push({
      id: "go.project",
      name: "プロジェクトを切り替え…",
      icon: "sitemap",
      keywords: "switch project change",
      children: () => projectList(store),
    });
  if (!store.config.allowEdit) return commands;

  // As with the number keys: narrowing keeps the selection, but no command marks pages that are not shown.
  const hidden = ![...store.selection.value].some((id) => tree.contains(id));
  commands.push(
    {
      id: "edit.read-mode",
      name: "閲覧モード",
      icon: "eye",
      keywords: "read view mode 切り替え",
      disabledReason: store.viewMode.value === "read" ? CURRENT : undefined,
      run: () => (store.viewMode.value = "read"),
    },
    {
      id: "edit.edit-mode",
      name: "編集モード",
      icon: "pen",
      keywords: "edit write mode 切り替え",
      disabledReason: store.viewMode.value === "edit" ? CURRENT : undefined,
      run: () => (store.viewMode.value = "edit"),
    },
    {
      id: "edit.box",
      name: marks.boxTool.value ? "範囲選択を終了" : "範囲選択",
      icon: "select-box",
      keywords: "box select multiple pages tool",
      keys: SHORTCUTS.boxSelect,
      disabledReason: editOnly(),
      run: () => (marks.boxTool.value = !marks.boxTool.value),
    },
    {
      id: "edit.mark",
      name: "マークを付ける / 外す…",
      icon: "check",
      keywords: "mark tag color label 色",
      keys: SHORTCUTS.marks,
      disabledReason: editOnly(
        marks.legend.value.length === 0 ? "凡例にマークがありません" : hidden && "選択中のページは絞り込みの外にあります",
      ),
      children: () => markList(store),
    },
    {
      id: "edit.clear",
      name: "選択を解除",
      icon: "close",
      keywords: "clear deselect selection",
      keys: SHORTCUTS.clear,
      disabledReason: editOnly(store.selection.value.size < 2 && "複数のページを選択していません"),
      run: () => marks.clearSelection(),
    },
    {
      id: "edit.undo",
      name: "元に戻す",
      icon: "undo",
      detail: "マークと凡例",
      keywords: "undo revert",
      keys: SHORTCUTS.undo,
      disabledReason: editOnly(!marks.canStep("undo") && "元に戻す変更がありません"),
      run: () => void marks.undo(),
    },
    {
      id: "edit.redo",
      name: "やり直す",
      icon: "refresh",
      detail: "マークと凡例",
      keywords: "redo repeat",
      keys: SHORTCUTS.redo,
      disabledReason: editOnly(!marks.canStep("redo") && "やり直す変更がありません"),
      run: () => void marks.redo(),
    },
    {
      id: "open.fields",
      name: "プロパティ設定",
      icon: "sliders",
      keywords: "property properties fields definitions settings",
      disabledReason: editOnly(),
      run: () => openDialog(detailsState(store).fieldManager),
    },
  );
  return commands;
}
