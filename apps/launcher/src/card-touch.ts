/**
 * Touch mode: a finger has no hover, so a library card's first tap is its hover. From rest, a tap on a card only lights
 * it as the mouse resting on it would (its buttons shown, the look of View options' Hover); from then on it's as under
 * the mouse: a tap on a button presses it, on the card opens it, and holding it opens its menu (card-menu.tsx). A tap
 * elsewhere lets it go back to rest.
 *
 * The root is marked [data-touch] while a finger was the last used, and loses it to the mouse or the keys, for app.css
 * to go by. The lit card is marked [data-touched]; its look comes from [data-focus] (spatial.ts's markCard), the tap
 * having put the focus in it, as every hover rule goes by that too.
 */
let armed: HTMLElement | null = null;
let touching = false;
/** The card the finger came down on, and whether it was lit already then. */
let tapped: HTMLElement | null = null;
let wasArmed = false;

const setArmed = (card: HTMLElement | null) => {
  if (card === armed) return;
  armed?.removeAttribute("data-touched");
  armed = card;
  card?.setAttribute("data-touched", "");
};

const setTouching = (on: boolean) => {
  if (on === touching) return;
  touching = on;
  document.documentElement.toggleAttribute("data-touch", on);
  if (!on) setArmed(null);
};

const cardOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>(".library-grid .library-tile") : null);

export function startCardTouch() {
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType !== "touch") {
        if (e.pointerType === "mouse") setTouching(false);
        tapped = null;
        return;
      }
      setTouching(true);
      tapped = cardOf(e.target);
      wasArmed = !!tapped && tapped === armed;
      // Down anywhere but on the lit card: it goes back to rest.
      if (!wasArmed) setArmed(null);
    },
    true,
  );
  // The mouse moving, or a key: no longer touch.
  window.addEventListener("pointermove", (e) => e.pointerType === "mouse" && (e.movementX || e.movementY) && setTouching(false), { passive: true });
  window.addEventListener("keydown", () => setTouching(false), true);
  window.addEventListener(
    "click",
    (e) => {
      if (!touching || !tapped || wasArmed || !tapped.contains(e.target as Node)) return;
      // The first tap: only lit, nothing pressed or opened.
      e.preventDefault();
      e.stopImmediatePropagation();
      const card = tapped;
      tapped = null;
      setArmed(card);
      if (!card.contains(document.activeElement)) card.querySelector<HTMLElement>(".card-open")?.focus({ preventScroll: true });
    },
    true,
  );
  // A long press on a card at rest doesn't open its menu: only once it's lit.
  window.addEventListener(
    "contextmenu",
    (e) => {
      if (!touching || !tapped || wasArmed) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
}

/** Whether a card's hold may open its menu: always but in touch mode, where only once it's lit. */
export const holdOpens = (card: Element) => !touching || card === armed;
