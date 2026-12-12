/**
 * The library coming into view (at the start, back from a page or from Discover): its banners slide down and fade in,
 * then a moment after its search bar's row, then a moment after that its cards one after another. Only what's on the
 * screen as it comes, and only once: cards drawn again just after (the catalog arriving) don't play it again.
 *
 * Started before the first picture of it is drawn (App.tsx's layout effect, or a MutationObserver's callback, both
 * before the page is painted), so nothing shows first and then moves. Script, not CSS: a CSS animation's clock ran on
 * while a large library was still being drawn, and its cards showed whole first.
 */
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const DROP: Keyframe[] = [
  { opacity: 0, transform: "translateY(-10px)" },
  // No opacity at the end: each part fades to its own, so a see-through card (Uninstalled transparency) lands see-through.
  { transform: "none" },
];
/** The same for the Single row layout's cards, by `translate`: their transform is the grown card's, and moves them aside. */
const DROP_ROW: Keyframe[] = [
  { opacity: 0, translate: "0 -10px" },
  { translate: "0 0" },
];
/** When each part starts, in ms: the banners, a moment later the search bar's row, a moment later the cards. */
const BANNERS = 0;
const BAR = 180;
const CARDS = 360;
/** Between one card and the next. */
const STEP = 45;

/** Plays it in `layer` as soon as the library's cards are there. Gives back a way to stop waiting. */
export function enterLibrary(layer: HTMLElement): () => void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const played: Animation[] = [];
  const play = () => {
    const cards = [...layer.querySelectorAll<HTMLElement>(".library-grid > .entry-card, .library-split")];
    if (!cards.length) return false;
    const [height, width] = [window.innerHeight, window.innerWidth];
    // On the screen across too: the Single row layout's cards run on past its side.
    const onScreen = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < height && r.right > 0 && r.left < width && r.width > 0;
    };
    const drop = (el: Element, delay: number) =>
      played.push(el.animate(el.parentElement?.closest(".bottom-row") ? DROP_ROW : DROP, { duration: 500, delay, easing: EASE, fill: "backwards" }));
    layer.querySelectorAll(".banner-slides, :not(.banner-slide) > .continue").forEach((el) => onScreen(el) && drop(el, BANNERS));
    layer.querySelectorAll(".playlists, .search-row").forEach((el) => onScreen(el) && drop(el, BAR));
    layer.querySelectorAll(".console-section > h2").forEach((el) => onScreen(el) && drop(el, CARDS));
    let n = 0;
    for (const card of cards) if (onScreen(card)) drop(card, CARDS + n++ * STEP);
    return true;
  };
  if (play()) return () => {};
  // Not there yet (the library still loading): as soon as they are, before they're drawn.
  const watch = new MutationObserver(() => play() && stop());
  const giveUp = setTimeout(() => stop(), 4000);
  const stop = () => {
    watch.disconnect();
    clearTimeout(giveUp);
  };
  watch.observe(layer, { childList: true, subtree: true });
  return stop;
}

/**
 * The library going (an app's page opened, another tab): a copy of it as it was, where it was scrolled to, fades out over
 * what comes, which comes in as it does (App.tsx's useEnterOnChange). A copy: the library itself is hidden at once. Put
 * in the page's scroll area, so the page's styles are its, but placed by the window, so it doesn't scroll with it.
 */
/** Where the library sits in the page, kept while it shows: it's hidden by the time it's left. */
export type LibrarySpot = { left: number; top: number; wide: number; at: number };

export function librarySpot(layer: HTMLElement, scroller: HTMLElement): LibrarySpot {
  return { left: layer.offsetLeft - scroller.offsetLeft, top: layer.offsetTop - scroller.offsetTop, wide: layer.offsetWidth, at: scroller.scrollTop };
}

export function leaveLibrary(layer: HTMLElement, scroller: HTMLElement, { left, top, wide, at }: LibrarySpot) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !layer.childElementCount) return;
  // Its copy goes just where the library sat, not shifted aside.
  const copy = layer.cloneNode(true) as HTMLElement;
  copy.hidden = false;
  Object.assign(copy.style, { position: "absolute", left: `${left}px`, top: `${top}px`, width: `${wide}px`, margin: "0", transform: `translateY(${-at}px)` });
  const box = document.createElement("div");
  box.className = "library-leaving";
  box.setAttribute("aria-hidden", "true");
  box.inert = true;
  Object.assign(box.style, { position: "absolute", left: `${scroller.offsetLeft}px`, top: `${scroller.offsetTop}px`, width: `${scroller.clientWidth}px`, height: `${scroller.clientHeight}px`, overflow: "hidden", pointerEvents: "none", zIndex: "4" });
  box.append(copy);
  scroller.append(box);
  box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: "ease", fill: "forwards" }).finished.then(
    () => box.remove(),
    () => box.remove(),
  );
  // Gone in any case, should its fade not finish (a window in the background, whose animations wait).
  setTimeout(() => box.remove(), 400);
}
