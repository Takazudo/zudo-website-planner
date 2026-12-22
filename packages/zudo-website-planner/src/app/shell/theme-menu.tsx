import { computed, getScope, signal } from "@takazudo/zfb/zudo-react";
import { ModalDialog } from "../ui/modal-dialog.js";
import { persistThemePreference, type PlannerStore, type ThemePreference } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { commandState } from "../commands/command-state.js";
import { CURRENT } from "../commands/planner-commands.js";

const PREFERENCES: ThemePreference[] = ["light", "dark", "system"];
const LABELS: Record<ThemePreference, string> = { light: "ライト", dark: "ダーク", system: "システム" };
const ICONS: Record<ThemePreference, string> = { light: "sun", dark: "moon", system: "monitor" };

function selectPreference(store: PlannerStore, preference: ThemePreference) {
  store.themePreference.value = preference;
  persistThemePreference(preference);
}

function PreferenceChoices(props: { store: PlannerStore }) {
  const { store } = props;
  const scope = getScope();
  const items: { current: HTMLButtonElement | null }[] = PREFERENCES.map(() => ({ current: null }));
  const focusChecked = () => items[PREFERENCES.indexOf(store.themePreference.value)]?.current?.focus();
  scope.onActivate(() => {
    const frame = requestAnimationFrame(focusChecked);
    return () => cancelAnimationFrame(frame);
  });
  const helper = computed(() => `端末の設定に従います（現在: ${LABELS[store.systemTheme.value]}）`);
  const onKeyDown = (event: Event) => {
    const keyboard = event as KeyboardEvent;
    if (keyboard.isComposing) return;
    const current = PREFERENCES.indexOf(store.themePreference.value);
    let next: number;
    switch (keyboard.key) {
      case "Home":
        next = 0;
        break;
      case "End":
        next = PREFERENCES.length - 1;
        break;
      case "ArrowRight":
      case "ArrowDown":
        next = current + 1;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        next = current - 1;
        break;
      default:
        return;
    }
    keyboard.preventDefault();
    selectPreference(store, PREFERENCES[(next + PREFERENCES.length) % PREFERENCES.length]);
    focusChecked();
  };
  return (
    <div class="zwp-theme-menu">
      <div class="zwp-theme-menu__choices" role="radiogroup" aria-label="カラースキーム" on:keydown={onKeyDown}>
        {PREFERENCES.map((preference, index) => {
          const checked = computed(() => store.themePreference.value === preference);
          return (
            <button
              type="button"
              role="radio"
              ref={items[index]}
              class="zwp-theme-menu__choice"
              aria-checked={computed(() => (checked.value ? "true" : "false"))}
              tabindex={computed(() => (checked.value ? 0 : -1))}
              aria-describedby={preference === "system" ? "zwp-theme-system-desc" : undefined}
              on:click={() => selectPreference(store, preference)}
            >
              <Glyph store={store} name={ICONS[preference]} />
              <span>{LABELS[preference]}</span>
            </button>
          );
        })}
      </div>
      <p id="zwp-theme-system-desc" class="zwp-theme-menu__helper">
        {helper}
      </p>
    </div>
  );
}

/** Header control: shows the current preference and opens the light/dark/system chooser. */
export function ThemeMenu(props: { store: PlannerStore }) {
  const { store } = props;
  const session = signal(0);
  getScope().onActivate(() =>
    commandState(store).register(() =>
      PREFERENCES.map((preference) => ({
        id: `view.theme-${preference}` as const,
        name: "テーマ: " + LABELS[preference],
        icon: ICONS[preference],
        keywords: "theme color scheme appearance mode カラースキーム " + preference,
        disabledReason: store.themePreference.value === preference ? CURRENT : undefined,
        run: () => selectPreference(store, preference),
      })),
    ),
  );
  const label = computed(() => `表示テーマ: ${LABELS[store.themePreference.value]}`);
  return (
    <>
      <button
        type="button"
        class="zwp-icon-button zwp-theme-button"
        aria-label={label}
        data-zwp-tip={label}
        aria-haspopup="dialog"
        on:click={() => {
          session.value += 1;
        }}
      >
        {PREFERENCES.map((preference) => (
          <span class="zwp-theme-icon" hidden={computed(() => store.themePreference.value !== preference)}>
            <Glyph store={store} name={ICONS[preference]} />
          </span>
        ))}
      </button>
      <ModalDialog store={store} session={session} title="表示テーマ" titleId="zwp-theme-title" class="zwp-theme-dialog">
        {() => <PreferenceChoices store={store} />}
      </ModalDialog>
    </>
  );
}
