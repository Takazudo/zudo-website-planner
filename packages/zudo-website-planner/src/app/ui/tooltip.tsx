import { getScope } from "@takazudo/zfb/zudo-react";
import { openDelay, placeTip, TIP_GRACE } from "./tooltip-logic.js";

const TIP_ID = "zwp-tip";
const words = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

/**
 * The one tooltip of the app. A control opts in with `data-zwp-tip`, plus
 * `data-zwp-tip-keys` for its shortcut and `data-zwp-tip-slow` when the tip
 * names a page. It never replaces the accessible name of the control.
 */
export function Tooltip() {
  const tipRef: { current: HTMLDivElement | null } = { current: null };
  const textRef: { current: HTMLSpanElement | null } = { current: null };
  const keysRef: { current: HTMLElement | null } = { current: null };

  getScope().onActivate(() => {
    const tip = tipRef.current;
    const text = textRef.current;
    const keys = keysRef.current;
    if (!tip || !text || !keys || !("showPopover" in tip)) return;

    let control: HTMLElement | null = null;
    /** Waiting to open. */
    let pending: HTMLElement | null = null;
    /** Pressed or dismissed: stays quiet until the pointer or the focus leaves it. */
    let quiet: HTMLElement | null = null;
    let openTimer = 0;
    let closeTimer = 0;
    let closedAt = -Infinity;
    /** The last input moved the focus by hand. Focus that returns from a dialog must not open a tip. */
    let navigating = false;

    const controlOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>("[data-zwp-tip]") : null);
    const usable = (element: HTMLElement) => {
      const dialog = document.querySelector("dialog[open]");
      if (dialog && !dialog.contains(element)) return false;
      return element.isConnected && Boolean(element.dataset.zwpTip) && element.checkVisibility({ visibilityProperty: true });
    };

    const describe = (element: HTMLElement, on: boolean) => {
      const ids = (element.getAttribute("aria-describedby") ?? "").split(" ").filter((id) => id && id !== TIP_ID);
      const name = words(element.getAttribute("aria-label") ?? element.textContent);
      // A screen reader would read a tip that only repeats the name twice.
      if (on && element.tabIndex >= 0 && words(element.dataset.zwpTip) !== name) ids.push(TIP_ID);
      if (ids.length) element.setAttribute("aria-describedby", ids.join(" "));
      else element.removeAttribute("aria-describedby");
    };

    const render = (element: HTMLElement) => {
      text.textContent = element.dataset.zwpTip ?? "";
      keys.textContent = element.dataset.zwpTipKeys ?? "";
      keys.hidden = !element.dataset.zwpTipKeys;
      describe(element, true);
      const view = { width: document.documentElement.clientWidth, height: window.innerHeight };
      const { left, top } = placeTip(element.getBoundingClientRect(), tip.getBoundingClientRect(), view);
      tip.style.left = left + "px";
      tip.style.top = top + "px";
    };

    const cancel = () => {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      closeTimer = 0;
      pending = null;
    };
    const hide = () => {
      cancel();
      if (!control) return;
      describe(control, false);
      control = null;
      closedAt = performance.now();
      watcher.disconnect();
      if (tip.matches(":popover-open")) tip.hidePopover();
    };
    // React to the control changing or going away while its tip is open.
    const watcher = new MutationObserver((records) => {
      if (!control) return;
      if (!usable(control)) hide();
      else if (records.some(({ target, attributeName }) => target === control && attributeName?.startsWith("data-zwp-tip")))
        render(control);
    });
    const show = (element: HTMLElement) => {
      hide();
      if (!usable(element)) return;
      control = element;
      tip.showPopover();
      render(element);
      watcher.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["hidden", "class", "open", "data-zwp-tip", "data-zwp-tip-keys"],
      });
    };
    const request = (element: HTMLElement, keyboard: boolean) => {
      if (element === control) {
        clearTimeout(closeTimer);
        closeTimer = 0;
        return;
      }
      if (element === pending || element === quiet) return;
      const sinceClosed = control ? 0 : performance.now() - closedAt;
      const delay = openDelay({ slow: "zwpTipSlow" in element.dataset, keyboard, sinceClosed });
      hide();
      if (delay === 0) return show(element);
      pending = element;
      openTimer = window.setTimeout(() => {
        pending = null;
        show(element);
      }, delay);
    };
    const dismiss = () => {
      quiet = control ?? pending;
      hide();
    };

    // An open dialog makes the tip inert, so the pointer is compared with its box instead of its element.
    const onTip = (event: PointerEvent) => {
      if (!control) return false;
      const box = tip.getBoundingClientRect();
      return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    };
    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.buttons) return;
      if (onTip(event)) return;
      const element = controlOf(event.target);
      if (quiet && quiet !== element) quiet = null;
      if (element) request(element, false);
      else if (pending) cancel();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!control || event.pointerType === "touch") return;
      if (onTip(event) || control.contains(event.target as Node)) {
        clearTimeout(closeTimer);
        closeTimer = 0;
      } else if (!closeTimer) closeTimer = window.setTimeout(hide, TIP_GRACE);
    };
    const onPointerOut = (event: PointerEvent) => {
      if (!event.relatedTarget && event.pointerType !== "touch") {
        quiet = null;
        hide();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      navigating = false;
      if (control || pending) dismiss();
      if (event.pointerType !== "touch") quiet = controlOf(event.target);
    };
    const onFocusIn = (event: FocusEvent) => {
      const element = controlOf(event.target);
      if (element && element === event.target && navigating) request(element, true);
      else if (event.target !== control) hide();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.target === quiet) quiet = null;
      if (event.target === control || event.target === pending) hide();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      navigating = /^(Tab|Arrow\w+|Home|End)$/.test(event.key);
      // Pressing the control may change its text, which stays readable. Any other key acts elsewhere.
      if (["Enter", " ", "Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
      if (control || pending) dismiss();
    };

    const listeners = new AbortController();
    const listen = <K extends keyof DocumentEventMap>(type: K, handler: (event: DocumentEventMap[K]) => void) =>
      document.addEventListener(type, handler, { capture: true, passive: true, signal: listeners.signal });
    listen("pointerover", onPointerOver);
    listen("pointermove", onPointerMove);
    listen("pointerout", onPointerOut);
    listen("pointerdown", onPointerDown);
    listen("focusin", onFocusIn);
    listen("focusout", onFocusOut);
    listen("keydown", onKeyDown);
    listen("scroll", hide);
    listen("wheel", dismiss);
    listen("close" as "scroll", hide);
    window.addEventListener("blur", hide, { signal: listeners.signal });
    window.addEventListener("resize", hide, { signal: listeners.signal });
    return () => {
      hide();
      listeners.abort();
    };
  });

  return (
    <div class="zwp-tip" id={TIP_ID} role="tooltip" popover="manual" ref={tipRef}>
      <span ref={textRef} />
      <kbd class="zwp-tip__keys" ref={keysRef} hidden />
    </div>
  );
}
