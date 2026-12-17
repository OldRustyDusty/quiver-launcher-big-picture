/**
 * A library group on one row (Group by's Single row groups): its cards slide sideways, cut at the edges where there
 * are more, which fade out there (app.css), and a big arrow at each end slides it along 3 or 4 cards at a time.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { sound } from "./ui-sound";
import { native } from "./native";

/** Below the cards, to the window's edge; and how short the banner may get to fit the Single row layout's page. */
const GAP = 24;
const MIN_BANNER = 140;
/** With no banner at the top: room kept where a short one goes (its 196px and 40px under it), the search bar no higher. */
const NO_BANNER = 236;
/** The row's box over its cards, for the big card's border and glow: as in app.css. */
const HEAD = 40;
/** How long the pointer, moving fast, stays on a card before it grows (ms). */
const DWELL = 70;
/** The margin round each arrow that's the arrow's, not the card's under it (app.css's .group-arrow::before). */
const ARROW_ROOM = 56;

/**
 * `bottom`: the Single row layout's, sat at the bottom of the window, however little there is above it. `more`: there
 * are more cards to draw, called as the row nears the end of those it has.
 */
export function GroupRow({ children, bottom, more, hoverScroll, wheelCards }: { children: ReactNode; bottom?: boolean; more?: () => void; hoverScroll?: boolean; wheelCards?: boolean }) {
  // Settings → Mouse and scrolling's Single row scroll, Card by card: the wheel picks the next card (stepRef, below).
  const wheelCardsRef = useRef(wheelCards);
  wheelCardsRef.current = wheelCards;
  const stepRef = useRef<(way: 1 | -1) => void>(() => {});
  // Scroll on arrow hover (Library look): the pointer on an arrow slides the row on that way every second, till it leaves.
  const hovering = useRef(0);
  const stopHover = () => {
    clearInterval(hovering.current);
    hovering.current = 0;
  };
  useEffect(() => {
    if (!hoverScroll) stopHover();
    return stopHover;
  }, [hoverScroll]);
  const hoverArrow = (way: 1 | -1) =>
    hoverScroll ? { onPointerEnter: () => (stopHover(), (hovering.current = window.setInterval(() => slideRef.current?.(way), 1000))), onPointerLeave: stopHover } : {};
  const box = useRef<HTMLDivElement>(null);
  const moreRef = useRef(more);
  moreRef.current = more;
  // The latest slide (below), for the wheel's listener.
  const slideRef = useRef<(way: 1 | -1) => void>(() => {});
  // The Single row layout's page, made to fit the window with nothing to scroll: the banner at the top, the search bar
  // halfway down the room between it and the cards, the cards at the bottom 24px off its edge. The row is as tall as a
  // grown card (so nothing moves as one grows): 1.8 times a card's size where there's room, else less, down to 1.3 times;
  // then the banner gets shorter, down to MIN_BANNER, however tall it's set to be; then the cards grow less, down to
  // not at all. And the window can't be made shorter than that at its smallest (native.ts).
  useLayoutEffect(() => {
    const row = box.current;
    if (!bottom || !row) return;
    let found: HTMLElement | null = row.parentElement;
    while (found && !/auto|scroll/.test(getComputedStyle(found).overflowY)) found = found.parentElement;
    const view = found ?? document.documentElement;
    const scope = row.closest(".kept-box") ?? document;
    view.scrollTop = 0;
    view.style.overflowY = "hidden";
    // Not scrolled even by the focus moving to a card (scrollIntoView scrolls what hides its overflow too).
    // Only while the library shows: the page it's on is kept, hidden, under Discover and Settings, which scroll as ever.
    const showing = () => row.getClientRects().length > 0;
    const still = () => void (showing() && view.scrollTop && (view.scrollTop = 0));
    view.addEventListener("scroll", still, { passive: true });
    // The mouse's wheel, up and down anywhere on the page (which has nothing to scroll): the row slid along as its arrows
    // do, down on, up back; once a turn of it, not once each notch. Not over the banner when its wheel steps it (its
    // own, first), nor in a menu or list that scrolls itself.
    let wheeled = 0;
    const wheel = (e: WheelEvent) => {
      if (!showing() || e.defaultPrevented || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if ((e.target as Element | null)?.closest?.(".menu, [role='dialog'], [role='listbox']")) return;
      e.preventDefault();
      if (performance.now() - wheeled < (wheelCardsRef.current ? 90 : 300)) return;
      wheeled = performance.now();
      (wheelCardsRef.current ? stepRef.current : slideRef.current)(e.deltaY > 0 ? 1 : -1);
    };
    view.addEventListener("wheel", wheel, { passive: false });
    let frame = 0;
    let least = 0;
    const resized = new ResizeObserver(() => later());
    const place = () => {
      frame = 0;
      // Hidden (another page showing): the page scrolls, and the window may be as short as it likes.
      view.style.overflowY = showing() ? "hidden" : "";
      if (!showing()) return void (least && ((least = 0), native.setMinHeight(0)));
      const scroller = grid();
      if (!scroller) return;
      const banner = scope.querySelector<HTMLElement>(".banner-slides, .continue");
      const bar = scope.querySelector<HTMLElement>(".library-bar");
      // Laid out without what's set here, to measure.
      row.style.marginTop = "";
      if (bar) bar.style.marginTop = "";
      banner?.classList.remove("fit-banner");
      const rest = [...scroller.children].filter((el): el is HTMLElement => el.matches(".entry-card, .library-split"));
      // Every card keeps room under its picture for the longest name's lines (Two lines, Full): the pictures and the names'
      // first lines level, a second line going under the first; each card grows from the top of its name, so the names
      // under a big card stay where they were, none cut off at the row's foot.
      for (const card of rest) card.style.removeProperty("--tile-names");
      const names = Math.max(0, ...rest.map((card) => {
        const cover = card.querySelector<HTMLElement>(".card-cover");
        return cover ? card.offsetHeight - cover.offsetHeight - cover.offsetTop : 0;
      }));
      if (names) for (const card of rest) card.style.setProperty("--tile-names", `${names}px`);
      const tall = rest.length ? Math.max(...rest.map((c) => c.offsetHeight)) : 0;
      if (rest[0]) resized.observe(rest[0]);
      if (!tall) return;
      // The page's pixels against the screen's (the interface size, zoom.ts).
      const box = view.getBoundingClientRect();
      const z = box.height / (view.offsetHeight || box.height) || 1;
      const top = (row.getBoundingClientRect().top - box.top) / z + view.scrollTop;
      // The row runs 12px past its cards at each end (app.css), those at its foot within the GAP.
      const ghost = banner || !bar ? 0 : NO_BANNER;
      // Less the 40px the row's box reaches up over its cards, for the big card's border and glow (app.css).
      const room = view.clientHeight - GAP - 12 - HEAD - top - ghost;
      const high = banner?.offsetHeight ?? 0;
      // The room kept for no banner goes first, all of it if need be, as a banner's height does down to MIN_BANNER.
      const spare = banner ? Math.max(0, high - MIN_BANNER) : ghost;
      let grow = Math.min(1.8, room / tall);
      let shorter = 0;
      if (grow < 1.3) {
        shorter = Math.min(spare, (1.3 - grow) * tall);
        grow = Math.max(1, (room + shorter) / tall);
      }
      grow = Math.min(1.8, Math.max(1, grow));
      if (banner && shorter > 0) {
        banner.style.setProperty("--fit-h", `${high - shorter}px`);
        banner.classList.add("fit-banner");
      }
      const free = Math.max(0, room + shorter - tall * grow);
      if (bar) bar.style.marginTop = `${ghost - (banner ? 0 : shorter) + free / 2}px`;
      row.style.marginTop = `${bar ? free / 2 : free}px`;
      scroller.style.setProperty("--grow", String(grow));
      // Its arrows halfway up a card not grown (app.css).
      row.style.setProperty("--row-tall", `${tall}px`);
      // And 40px over them for the big card's ring and glow, the row's box reaching up into the room above it (app.css).
      scroller.style.height = `${Math.ceil(tall * grow) + 24 + HEAD}px`;
      // The window no shorter than all of it at its smallest: the banner at MIN_BANNER, the cards not grown.
      const around = window.innerHeight - box.height;
      const smallest = Math.ceil(around + (top - spare + tall + GAP + 12 + HEAD) * z);
      if (Math.abs(smallest - least) > 2) {
        least = smallest;
        native.setMinHeight(least);
      }
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    place();
    resized.observe(view);
    resized.observe(row);
    for (const el of view.children) resized.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      view.style.overflowY = "";
      row.style.removeProperty("--row-tall");
      view.removeEventListener("scroll", still);
      view.removeEventListener("wheel", wheel);
      row.style.marginTop = "";
      const bar = scope.querySelector<HTMLElement>(".library-bar");
      if (bar) bar.style.marginTop = "";
      scope.querySelector(".fit-banner")?.classList.remove("fit-banner");
      const scroller = grid();
      scroller?.style.removeProperty("height");
      scroller?.style.removeProperty("--grow");
      if (scroller) for (const card of scroller.children) (card as HTMLElement).style.removeProperty("--tile-names");
      if (least) native.setMinHeight(0);
    };
  }, [bottom]);
  // The card that's grown (app.css): always one, the first to start with. The one the pointer's over, still it across the
  // gap to the next, so moving along the row goes from card to card; above the cards not grown (beside the grown one),
  // below them or off the row, it stays as it is. Not one an arrow's circle touches (data-under-arrow, below).
  useLayoutEffect(() => {
    const scroller = grid();
    if (!bottom || !scroller) return;
    let grown: HTMLElement | null = null;
    let lit: HTMLElement | null = null;
    const glow = Object.assign(document.createElement("span"), { className: "card-glow" });
    const ring = Object.assign(document.createElement("span"), { className: "card-ring" });
    ring.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
    // A soft white wash over the picture while the pointer's down among its buttons (app.css's [data-on-buttons]).
    const wash = Object.assign(document.createElement("span"), { className: "card-wash" });
    for (const el of [glow, ring, wash]) el.setAttribute("aria-hidden", "true");
    // The glow and border over the picture's edge, not in it: the picture cuts off what's past its edges, so they're on
    // the card's button round it, put where the picture is, 4px bigger all round.
    const fit = () => {
      const cover = grown?.querySelector<HTMLElement>(".card-cover");
      if (!cover) return;
      const radius = parseFloat(getComputedStyle(cover).borderTopLeftRadius) || 8;
      for (const el of [glow, ring]) Object.assign(el.style, { top: `${cover.offsetTop - 4}px`, left: `${cover.offsetLeft - 4}px`, width: `${cover.offsetWidth + 8}px`, height: `${cover.offsetHeight + 8}px`, borderRadius: `${radius + 4}px` });
    };
    const sized = new ResizeObserver(fit);
    const cards = () => [...scroller.children].filter((el): el is HTMLElement => el.matches(".entry-card, .library-split"));
    // A tick as a card's picked, by the pointer or a controller's (or the keys') focus: once for each.
    let ticked: HTMLElement | null = null;
    // Just picked (not the first, as the row comes): its buttons fade in and show a moment, then, the mouse not on it,
    // fade out (app.css's [data-fresh]); it stays the one picked.
    let fresh = 0;
    const grow = (card: HTMLElement | null, quiet = false) => {
      if (card === grown) return;
      if (card && card !== ticked) sound("cardPick");
      ticked = card;
      grown?.removeAttribute("data-grown");
      grown?.removeAttribute("data-fresh");
      card?.setAttribute("data-grown", "");
      window.clearTimeout(fresh);
      if (card && !quiet) {
        card.setAttribute("data-fresh", "");
        fresh = window.setTimeout(() => card.removeAttribute("data-fresh"), 1000);
      }
      grown = card;
      // Its glow and border (app.css): one of each, moved to the big card.
      const cover = card?.querySelector<HTMLElement>(".card-cover");
      const open = cover?.parentElement;
      sized.disconnect();
      if (cover && open) {
        open.append(glow, ring);
        cover.append(wash);
        fit();
        sized.observe(cover);
      } else (glow.remove(), ring.remove(), wash.remove());
      lit?.removeAttribute("data-on-buttons");
      lit = null;
      after();
    };
    // The cards after the grown one, moved aside for it (app.css): marked one by one, so only those whose place changes
    // (between the old grown card and the new) are styled again. A rule for every card after it restyled the whole row
    // at each step.
    const after = () => {
      let past = false;
      for (const el of scroller.children) {
        if (!(el instanceof HTMLElement) || !el.matches(".entry-card, .library-split")) continue;
        if (el.hasAttribute("data-after-grown") !== past) el.toggleAttribute("data-after-grown", past);
        if (el === grown) past = true;
      }
    };
    // The first, without a tick; again as cards come and go (a search, a filter) and the grown one's gone.
    const first = () => {
      if (grown && grown.parentElement === scroller) return after();
      grown = null;
      ticked = cards()[0] ?? null;
      grow(ticked, true);
    };
    first();
    const changed = new MutationObserver(first);
    changed.observe(scroller, { childList: true });
    // The keys' or a controller's focus grows its card too.
    const focused = (e: FocusEvent) => {
      const card = (e.target as Element | null)?.closest<HTMLElement>(".entry-card, .library-split");
      if (card && card.parentElement === scroller) grow(card);
    };
    scroller.addEventListener("focusin", focused);
    // Card by card: ignore hover, a card not picked clicked: only picked (grown), its main button not pressed nor its
    // page opened; a click on it once picked does as ever.
    // Whether it was the one picked as the mouse went down: the focus a press gives a card picks it before the click.
    // Picked as the mouse goes down, its press kept from the card (no focus by the press, no mousedown nor mouseup), and
    // the click that ends it swallowed, wherever it lands as the cards move.
    let swallow = false;
    const down = (e: PointerEvent) => {
      swallow = false;
      if (e.pointerType !== "mouse" || e.button !== 0 || !document.documentElement.hasAttribute("data-hover-pick-off")) return;
      const card = (e.target as Element | null)?.closest<HTMLElement>(".entry-card, .library-split");
      if (!card || card.parentElement !== scroller || card === grown) return;
      e.preventDefault();
      swallow = true;
      grow(card);
      onPicked = card;
      card.querySelector<HTMLElement>(".card-open")?.focus({ preventScroll: true });
    };
    const pressed = (e: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("pointerdown", down, true);
    // On the window, ahead of the card's own (React's, at the page's root: Clicking a card's Play / Install).
    window.addEventListener("click", pressed, true);
    // The little lift of a card under the mouse, past the picked one (app.css): a quick whoosh with it. And the mouse
    // onto the picked card, or onto one of its buttons: a soft whoom (ui-sound.ts).
    let lifted: HTMLElement | null = null;
    let onPicked: Element | null = null;
    const lift = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const card = (e.target as Element | null)?.closest<HTMLElement>(".entry-card, .library-split");
      const mine = card && card.parentElement === scroller ? card : null;
      const now = mine && mine !== grown && document.documentElement.hasAttribute("data-hover-pick-off") ? mine : null;
      if (now && now !== lifted) sound("cardLift");
      lifted = now;
      // A button (a menu's own button by its menu, not twice); between the buttons, still the last one, so going from
      // button to button is a whoom each, not one for the card between.
      const target = e.target as Element;
      const button = target.closest(".tile-overlay .menu-button") ?? target.closest(".tile-overlay button");
      const spot = mine && mine === grown ? (button ?? mine) : null;
      if (spot === mine && onPicked && onPicked !== mine && target.closest(".tile-overlay")) return;
      if (spot && spot !== onPicked && (spot !== mine || !onPicked)) sound(spot === mine ? "cardHover" : "buttonHover");
      onPicked = spot;
    };
    scroller.addEventListener("pointerover", lift);
    // The card under the pointer, by what the browser says it's over: nothing measured as it moves. In a gap, above the
    // cards not grown (only the grown one reaches up there) or below them it's over no card, so nothing changes; one an
    // arrow's circle touches lets the pointer through (app.css), so it's never the one.
    const moved = (e: PointerEvent) => {
      // Ignore mouse hover selection: the wheel picks the card, not the pointer.
      if (e.pointerType === "touch" || document.documentElement.hasAttribute("data-hover-pick-off")) return;
      const over = (e.target as Element | null)?.closest?.<HTMLElement>(".entry-card, .library-split");
      if (!over || over.parentElement !== scroller || over.hasAttribute("data-under-arrow")) return;
      // Swept across quickly, the cards on the way aren't each grown and shrunk in turn (all that drawing at once
      // lagged): the one the pointer stays on a moment, or comes to slowly.
      if (over === waiting) return;
      window.clearTimeout(timer);
      waiting = over;
      const speed = Math.hypot(e.movementX, e.movementY);
      if (speed < 6) return grow(over), void (waiting = null);
      timer = window.setTimeout(() => (waiting === over && grow(over), (waiting = null)), DWELL);
    };
    let timer = 0;
    let waiting: HTMLElement | null = null;
    scroller.addEventListener("pointermove", moved, { passive: true });
    // The pointer down among the big card's buttons, anywhere below their tops (the gaps between them too): the card
    // marked (data-on-buttons), a white wash fading over its picture (app.css). Above them, back off. Set here, not a
    // :hover inside :has(), which restyles every card as the pointer moves (docs/ui-performance.md).
    const onButtons = (e: PointerEvent) => {
      let on = false;
      const cover = grown?.querySelector<HTMLElement>(".card-cover");
      if (e.type === "pointermove" && grown && cover) {
        const tops = [...grown.querySelectorAll<HTMLElement>(".tile-overlay :is(button, .menu-button)")].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
        const box = cover.getBoundingClientRect();
        const top = Math.min(...tops.map((r) => r.top));
        on = tops.length > 0 && e.clientY >= top && e.clientY <= box.bottom && e.clientX >= box.left && e.clientX <= box.right;
      }
      const card = on ? grown : null;
      if (card === lit) return;
      lit?.removeAttribute("data-on-buttons");
      card?.setAttribute("data-on-buttons", "");
      lit = card;
    };
    scroller.addEventListener("pointermove", onButtons, { passive: true });
    scroller.addEventListener("pointerleave", onButtons);
    return () => {
      scroller.removeEventListener("pointermove", onButtons);
      scroller.removeEventListener("pointerleave", onButtons);
      sized.disconnect();
      changed.disconnect();
      window.clearTimeout(timer);
      scroller.removeEventListener("pointermove", moved);
      scroller.removeEventListener("focusin", focused);
      window.removeEventListener("click", pressed, true);
      window.removeEventListener("pointerdown", down, true);
      scroller.removeEventListener("pointerover", lift);

      grow(null);
      for (const el of scroller.querySelectorAll(":scope > [data-after-grown]")) el.removeAttribute("data-after-grown");
    };
  }, [bottom]);
  const grid = () => box.current?.querySelector<HTMLElement>(":scope > .library-grid") ?? null;
  // Card by card (the wheel): the next card along picked, given the focus (which grows it in Simple, and lights it as the
  // mouse over it would elsewhere), the row slid just enough to show it whole.
  stepRef.current = (way) => {
    const scroller = grid();
    if (!scroller) return;
    const all = [...scroller.children].filter((el): el is HTMLElement => el.matches(".entry-card, .library-split"));
    const now = all.find((el) => el.hasAttribute(bottom ? "data-grown" : "data-focus")) ?? null;
    const next = now ? all[all.indexOf(now) + way] : all[0];
    if (!next) return void (way > 0 && moreRef.current?.());
    if (!bottom) sound("rowStep");
    next.querySelector<HTMLElement>(".card-open")?.focus({ preventScroll: true });
    // Lit as the mouse over it would light it (its hover look), not with the keys' or a controller's ring: a script's
    // focus counts as theirs (spatial.ts's markCard).
    if (next.getAttribute("data-focus") === "keys") next.setAttribute("data-focus", "");
    // Clear of the fade at either end where there are more cards (app.css's --fade-l and --fade-r, 240px), in full;
    // in a row too narrow for that, in its middle.
    const wide = next.getBoundingClientRect().width;
    const edge = Math.min(248, Math.max(0, (scroller.clientWidth - wide) / 2));
    const left = next.getBoundingClientRect().left - scroller.getBoundingClientRect().left;
    const right = left + wide;
    const by = left < edge ? left - edge : right > scroller.clientWidth - edge ? right - (scroller.clientWidth - edge) : 0;
    if (by) scroller.scrollBy({ left: by, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  // Grid's rows, Card by card: ignore hover: a click on a card not picked only picks it (gives it the focus, its look
  // as the mouse over it once had); once picked, a click does as ever.
  useEffect(() => {
    const row = box.current;
    if (bottom || !row) return;
    // Whether it was the one picked as the mouse went down (the press's focus picks it before the click).
    let swallow = false;
    const down = (e: PointerEvent) => {
      swallow = false;
      if (e.pointerType !== "mouse" || e.button !== 0 || !document.documentElement.hasAttribute("data-hover-pick-off")) return;
      const card = (e.target as Element | null)?.closest<HTMLElement>(".entry-card, .library-split");
      if (!card || !row.contains(card) || card.hasAttribute("data-focus")) return;
      e.preventDefault();
      swallow = true;
      card.querySelector<HTMLElement>(".card-open")?.focus({ preventScroll: true });
    };
    const pressed = (e: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("click", pressed, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("click", pressed, true);
    };
  }, [bottom]);
  // Grid's rows: the wheel over a row slides it along (Single row scroll's Slide the row) or moves card by card (Card by
  // card), not down the page. Only
  // once the mouse has moved onto the row itself: a row the page scrolled under a still mouse leaves the wheel scrolling
  // the page, till the mouse moves on it; off it (above, below), the page again.
  useEffect(() => {
    const row = box.current;
    if (bottom || !row) return;
    let wheeled = 0;
    let on = false;
    // The row the wheel's tied to shows it (app.css): the others fade back, its cards a little bigger.
    const activate = (now: boolean) => {
      if (now === on) return;
      on = now;
      row.toggleAttribute("data-wheel-row", on);
      document.documentElement.toggleAttribute("data-row-active", on);
    };
    // Moved by the mouse itself, not the page scrolling under it (which the browser follows with a move that goes nowhere).
    // By where it is against where it was, not movementX (none from some mice and the page scrolling alike).
    let last = "";
    const moved = (e: PointerEvent) => {
      const at = `${e.clientX},${e.clientY}`;
      if (e.pointerType === "mouse" && last && at !== last) activate(true);
      last = at;
    };
    const left = () => activate(false);
    row.addEventListener("pointermove", moved, { passive: true });
    row.addEventListener("pointerleave", left);
    const wheel = (e: WheelEvent) => {
      if (!on || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (performance.now() - wheeled < (wheelCards ? 90 : 300)) return;
      wheeled = performance.now();
      (wheelCards ? stepRef.current : slideRef.current)(e.deltaY > 0 ? 1 : -1);
    };
    row.addEventListener("wheel", wheel, { passive: false });
    return () => {
      row.removeEventListener("wheel", wheel);
      row.removeEventListener("pointermove", moved);
      row.removeEventListener("pointerleave", left);
      activate(false);
    };
  }, [bottom, wheelCards]);
  // Whether there are more cards past each end: set on the box itself as it scrolls, not in React's state.
  useLayoutEffect(() => {
    const row = box.current;
    const scroller = grid();
    if (!row || !scroller) return;
    let frame = 0;
    const mark = () => {
      frame = 0;
      const left = scroller.scrollLeft > 2;
      const right = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 2;
      if (row.hasAttribute("data-more-left") !== left) row.toggleAttribute("data-more-left", left);
      if (row.hasAttribute("data-more-right") !== right) row.toggleAttribute("data-more-right", right);
      // Within two screens of the last card drawn: the next ones.
      if (moreRef.current && scroller.scrollLeft + 3 * scroller.clientWidth > scroller.scrollWidth) moreRef.current();
      // A card the arrow's circle touches, even slightly (its margin too, ARROW_ROOM), so it's picked only once the row slides on, where that arrow shows: left alone by the pointer (app.css),
      // never grown or clicked. Where it shows, moved aside for the grown one too, again once a card's done growing or shrinking (a grown one keeps its mark).
      const circles = [left && row.querySelector<HTMLElement>(":scope > .group-arrow.back"), right && row.querySelector<HTMLElement>(":scope > .group-arrow.on")]
        .filter((el): el is HTMLElement => Boolean(el))
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, radius: (el.offsetWidth / 2 + ARROW_ROOM) * (r.width / (el.offsetWidth || r.width)) };
        });
      // Only the few cards near each end measured (where they lie, the row's own numbers, first): a long row's every
      // card each frame of a slide was most of its cost.
      const near: HTMLElement[] = [];
      const first = scroller.firstElementChild as HTMLElement | null;
      const reach = 3 * (first?.offsetWidth ?? 0) + 200;
      for (const card of scroller.children) {
        if (!(card instanceof HTMLElement) || !card.matches(".entry-card, .library-split")) continue;
        const at = card.offsetLeft - (first?.offsetLeft ?? 0) - scroller.scrollLeft;
        if (at < reach || at > scroller.clientWidth - reach) near.push(card);
      }
      for (const card of marked) if (!near.includes(card)) (card.removeAttribute("data-under-arrow"), marked.delete(card));
      for (const card of near) {
        if (card.hasAttribute("data-grown")) continue;
        const r = card.getBoundingClientRect();
        const under = circles.some((c) => Math.hypot(c.x - Math.max(r.left, Math.min(c.x, r.right)), c.y - Math.max(r.top, Math.min(c.y, r.bottom))) < c.radius);
        if (card.hasAttribute("data-under-arrow") !== under) card.toggleAttribute("data-under-arrow", under);
        if (under) marked.add(card);
        else marked.delete(card);
      }
    };
    const marked = new Set<HTMLElement>();
    // A card done moving aside (not each of its parts' or its fade's ends).
    const settled = (e: TransitionEvent) => {
      if (e.propertyName === "transform" && (e.target as Element).parentElement === scroller) later();
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(mark);
    };
    mark();
    scroller.addEventListener("scroll", later, { passive: true });
    scroller.addEventListener("transitionend", settled);
    const resized = new ResizeObserver(later);
    resized.observe(scroller);
    // Cards come and go (a search, a filter): the ends again.
    const changed = new MutationObserver(later);
    changed.observe(scroller, { childList: true });
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", later);
      scroller.removeEventListener("transitionend", settled);
      resized.disconnect();
      changed.disconnect();
    };
  }, []);
  // 3 cards at a time, 4 where 5 or more show at once.
  const slide = (way: 1 | -1) => {
    const scroller = grid();
    const card = scroller?.querySelector<HTMLElement>(":scope > .entry-card");
    if (!scroller || !card) return;
    // A whoosh as it slides, only where there's further to go that way.
    const room = way > 0 ? scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1 : scroller.scrollLeft > 0;
    if (room) sound("rowSlide");
    const step = card.offsetWidth + (parseFloat(getComputedStyle(scroller).columnGap) || 0);
    const shown = Math.floor(scroller.clientWidth / step);
    scroller.scrollBy({ left: way * step * (shown >= 5 ? 4 : 3), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  slideRef.current = slide;
  const arrowSvgClass = `pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 box-content rounded-full bg-black/16 p-2 shadow-[0_2px_8px_rgb(0_0_0/0.12)] backdrop-blur-[6px] transition-[background-color,scale] duration-150 group-hover/arrow:scale-[1.06] group-hover/arrow:bg-black/32 ${
    bottom ? "top-[calc(100%-28px-var(--row-tall,0px)/2)]" : "top-1/2"
  }`;
  return (
    <div
      ref={box}
      className={`group-row${bottom ? " bottom-row" : " transition-opacity duration-[350ms]"} relative -mx-[var(--gutter)] overflow-x-clip select-none in-[.console-section.boxed]:mx-0 in-[.library-panelled]:ml-0`}
    >
      {children}
      <button
        type="button"
        className={`group-arrow back group/arrow pointer-events-none absolute -left-4 z-[2] block w-[150px] cursor-pointer rounded-none border-0 bg-transparent p-0 text-white opacity-0 transition-opacity duration-200 in-[.group-row[data-more-left]]:pointer-events-auto in-[.group-row[data-more-left]]:opacity-100 ${
          bottom ? "-top-[52px] -bottom-4" : "inset-y-0"
        }`}
        tabIndex={-1}
        aria-label={t({ message: "Previous", comment: "A library group on one row: the big arrow at its left end, sliding it back" })}
        onClick={() => slide(-1)}
        {...hoverArrow(-1)}
      >
        <ChevronLeft size={22} className={arrowSvgClass} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={`group-arrow on group/arrow pointer-events-none absolute -right-4 z-[2] block w-[150px] cursor-pointer rounded-none border-0 bg-transparent p-0 text-white opacity-0 transition-opacity duration-200 in-[.group-row[data-more-right]]:pointer-events-auto in-[.group-row[data-more-right]]:opacity-100 ${
          bottom ? "-top-[52px] -bottom-4" : "inset-y-0"
        }`}
        tabIndex={-1}
        aria-label={t({ message: "Next", comment: "A library group on one row: the big arrow at its right end, sliding it on" })}
        onClick={() => slide(1)}
        {...hoverArrow(1)}
      >
        <ChevronRight size={22} className={arrowSvgClass} aria-hidden="true" />
      </button>
    </div>
  );
}
