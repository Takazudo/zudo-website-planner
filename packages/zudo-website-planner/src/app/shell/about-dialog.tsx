import { signal } from "@takazudo/zfb/zudo-react";
import { ModalDialog } from "../ui/modal-dialog.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { BrandMark } from "./brand-mark.js";

export const PROJECT_SITE_URL = "https://zudo-website-planner.zudolab.dev/";

/** Header info button and the dialog that says what this app is and where its documentation lives. */
export function AboutButton(props: { store: PlannerStore }) {
  const { store } = props;
  const session = signal(0);
  return (
    <>
      <button
        type="button"
        class="zwp-icon-button zwp-about-button"
        aria-label="zudo-website-planner について"
        data-zwp-tip="zudo-website-planner について"
        aria-haspopup="dialog"
        on:click={() => {
          session.value += 1;
        }}
      >
        <Glyph store={store} name="about" />
      </button>
      <ModalDialog store={store} session={session} title="このアプリについて" titleId="zwp-about-title" class="zwp-about">
        {() => (
          <div class="zwp-about__content">
            <BrandMark class="zwp-about__mark" />
            <p class="zwp-about__name">zudo-website-planner</p>
            <p class="zwp-about__lead">AI と一緒にサイトマップを設計・確認するためのプランナーです。</p>
            <a class="zwp-about__link" href={PROJECT_SITE_URL} target="_blank" rel="noopener noreferrer">
              <span>{PROJECT_SITE_URL.replace(/^https:\/\//, "").replace(/\/$/, "")}</span>
              <Glyph store={store} name="external-link" />
              <span class="zwp-visually-hidden">（新しいタブで開きます）</span>
            </a>
          </div>
        )}
      </ModalDialog>
    </>
  );
}
