import { batch, computed, getScope } from "@takazudo/zfb/zudo-react";
import { detailsState, openDialog } from "../details/details-state.js";
import { ModalDialog } from "../ui/modal-dialog.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { closeNoteEditor, createNoteArea, NoteSection, openNoteEditor, projectNote, type NoteArea } from "./note-section.js";

const LABEL = "プロジェクトノート";

const areas = new WeakMap<PlannerStore, NoteArea>();

function projectNoteArea(store: PlannerStore): NoteArea {
  let area = areas.get(store);
  if (!area) areas.set(store, (area = createNoteArea()));
  return area;
}

/** Opens the dialog with the editor already open, which resumes an unconfirmed draft. */
export function openProjectNoteEditor(store: PlannerStore): void {
  batch(() => {
    openNoteEditor(store, projectNoteArea(store), projectNote(store));
    openDialog(detailsState(store).projectNote);
  });
}

/** Opens the project note. A dot on the icon tells that there is one. */
export function ProjectNoteButton(props: { store: PlannerStore; class: string }) {
  const { store } = props;
  const filled = computed(() => (store.project.value.body ?? "").trim() !== "");
  return (
    <button
      type="button"
      class={computed(() => "zwp-icon-button zwp-note-button " + props.class + (filled.value ? " zwp-note-button--filled" : ""))}
      data-zwp-tip={LABEL}
      aria-label={computed(() => LABEL + (filled.value ? "（記入あり）" : ""))}
      aria-haspopup="dialog"
      on:click={() => openDialog(detailsState(store).projectNote)}
    >
      <Glyph store={store} name="notebook" />
    </button>
  );
}

function ProjectNote(props: { store: PlannerStore }) {
  const { store } = props;
  const area = projectNoteArea(store);
  // Closing the dialog ends the editing session; unconfirmed text stays as a draft.
  getScope().onCleanup(() => closeNoteEditor(area));
  return (
    <NoteSection
      store={store}
      target={computed(() => projectNote(store))}
      area={area}
      label={LABEL}
      heading={computed(() => store.project.value.name)}
      headingLevel={3}
      hint="このプロジェクトの目的や TODO などを書けます"
    />
  );
}

export function ProjectNoteDialog(props: { store: PlannerStore }) {
  const { store } = props;
  return (
    <ModalDialog
      store={store}
      session={detailsState(store).projectNote}
      title={LABEL}
      titleId="zwp-project-note-title"
      class="zwp-project-note"
    >
      {() => <ProjectNote store={store} />}
    </ModalDialog>
  );
}
