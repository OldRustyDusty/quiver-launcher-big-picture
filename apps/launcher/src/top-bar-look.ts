/**
 * The top bar while a controller is in use (spatial.ts): its pages (Library, Discover, then Community, Downloads and
 * Settings, wherever the player put them) slide together to the middle of the bar, which the shoulder buttons go
 * between; its other buttons and lines fade out and back in, together on its right. One line under the open page
 * slides to the next as they change it. The mouse moving puts it back as it was. Not in TV mode (its own look) nor on
 * a phone's narrow bar (its tabs on a row of their own).
 */
import { zoom } from "./zoom";

/** What slides to the middle; the rest fades round to the right. */
const PAGES = ":scope > nav, :scope > .page-button";
const OPEN = ':scope > nav [aria-current="page"], :scope > .page-button[aria-current="page"]';
const EASE = "cubic-bezier(0.25, 1, 0.5, 1)";
const SLIDE = 320;
const FADE = 420;
/** The line's own width, scaled to the page's. */
const LINE = 100;

let watched: HTMLElement | null = null;
/** The furthest left its pages have been, at the bar's width then (centre). */
let leftmost: { width: number; at: number } | null = null;
let changed: MutationObserver | null = null;
let resized: ResizeObserver | null = null;

const bar = () => document.querySelector<HTMLElement>("header.topbar");
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The middle of the bar for its pages: the room each side of them made even (app.css's --pad-l and --pad-r). */
function centre(el: HTMLElement) {
  el.style.removeProperty("--pad-l");
  el.style.removeProperty("--pad-r");
  const pages = [...el.querySelectorAll<HTMLElement>(PAGES)];
  if (!pages.length) return;
  const left = Math.min(...pages.map((p) => p.offsetLeft));
  const right = Math.max(...pages.map((p) => p.offsetLeft + p.offsetWidth));
  // Twice how far off the middle they are: the spacers share the rest evenly, so half of it moves them.
  const off = el.clientWidth / 2 - (left + right) / 2;
  if (off > 0) el.style.setProperty("--pad-l", `${2 * off}px`);
  else if (off < 0) el.style.setProperty("--pad-r", `${-2 * off}px`);
  // In a window too narrow for them in the middle with all its buttons (the library's own, on Library), as far left as
  // they've had to be at this width, on every page: so they don't move from page to page.
  const width = el.clientWidth;
  if (leftmost?.width !== width) leftmost = { width, at: Infinity };
  el.style.removeProperty("--pages-shift");
  const at = Math.min(...pages.map((p) => p.offsetLeft));
  leftmost.at = Math.min(leftmost.at, at);
  if (at > leftmost.at + 0.5) el.style.setProperty("--pages-shift", `${leftmost.at - at}px`);
}

/** The line under the open page: placed at once, or sliding there from the page before. */
function slider(el: HTMLElement, glide: boolean, page?: HTMLElement) {
  // In the bar from the start (App.tsx): put on the page here, it restyled every card a :has() rule looks inside.
  const line = el.querySelector<HTMLElement>(":scope > .topbar-slider");
  if (!line) return;
  const at = el.hasAttribute("data-pad-look") ? (page ?? el.querySelector<HTMLElement>(OPEN)) : null;
  if (!at) {
    line.style.transition = "opacity 0.15s ease";
    line.style.opacity = "0";
    return;
  }
  // Where the page's button is drawn, in the bar's own pixels (the interface size, zoom.ts): asked once nothing in the
  // bar is moving, so it's where the button rests.
  const z = zoom();
  const box = el.getBoundingClientRect();
  const r = at.getBoundingClientRect();
  // Exactly as wide as what's drawn in the button (its icon and name), not its padding, which isn't even each side.
  const range = document.createRange();
  range.selectNodeContents(at);
  const c = range.getBoundingClientRect();
  const [left, width] = c.width ? [c.left, c.width] : [r.left, r.width];
  const x = (left - box.left) / z - el.clientLeft + el.scrollLeft;
  const y = (r.bottom - box.top) / z - el.clientTop - 3;
  const shown = line.style.opacity === "1";
  const moving = glide && shown && !still();
  // Its width by scaleX of a set width, not `width`: a transform alone is the graphics card's to move, so it slides on
  // smoothly while the page it's going to is still being built.
  const scale = Math.max(8, width / z) / LINE;
  // As quick as spatial.ts's BAR_SLIDE, which waits for it before the page changes.
  line.style.transition = moving ? `transform 0.22s ${EASE}` : sliding ? "none" : "opacity 0.2s ease";
  line.style.width = `${LINE}px`;
  line.style.transformOrigin = "0 0";
  line.style.transform = `translate(${x}px, ${y}px) scaleX(${scale})`;
  line.style.opacity = "1";
  return { line, x, y, scale };
}

/** While the bar slides into its controller look: the line rides along with it, so nothing else places it. */
let sliding = false;

function watch(el: HTMLElement) {
  if (watched === el) return;
  unwatch();
  watched = el;
  // A page opened, or the buttons changing with it (the library's own on Library): the middle and the line again.
  changed = new MutationObserver((records) => {
    const moved = records.some((r) => r.type === "childList" && [...r.addedNodes, ...r.removedNodes].some((n) => !(n instanceof Element) || !n.matches(".topbar-slider")));
    if (moved) centre(el);
    requestAnimationFrame(() => !sliding && slider(el, true));
  });
  changed.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current"] });
  let first = true;
  resized = new ResizeObserver(() => {
    // Its first call is just the bar being watched: already in place.
    if (first) return void (first = false);
    centre(el);
    requestAnimationFrame(() => !sliding && slider(el, false));
  });
  resized.observe(el);
}

function unwatch() {
  changed?.disconnect();
  resized?.disconnect();
  changed = resized = null;
  watched = null;
}

/** The line on to the page the shoulder buttons are going to, as they're pressed: not once it's open (spatial.ts). */
export function aimSlider(page: HTMLElement) {
  const el = bar();
  if (el?.hasAttribute("data-pad-look") && el.contains(page) && !sliding) slider(el, true, page);
}

/**
 * The page the shoulder buttons are going to lit at once (app.css's [data-heading]), the one open no longer: not once
 * the page has been built, which held the bar's change up till then. `null`: the open page's own again.
 */
export function headFor(page: HTMLElement | null) {
  const el = bar();
  if (!el) return;
  el.querySelector(":scope [data-heading]")?.removeAttribute("data-heading");
  if (page && el.hasAttribute("data-pad-look") && el.contains(page)) (page.setAttribute("data-heading", ""), el.setAttribute("data-heading", ""));
  else el.removeAttribute("data-heading");
}

let asked: boolean | null = null;

/**
 * Whether the top bar is in (or already queued for) its controller look — not in TV mode or a phone's narrow bar.
 * Checked by spatial.ts so rapid controller presses before the next animation frame sets [data-pad-look] never land
 * d-pad focus on the top bar's page buttons.
 */
export function padLookActive(): boolean {
  const el = bar();
  if (!el || asked === false) return false;
  if (el.hasAttribute("data-pad-look")) return true;
  if (asked !== true) return false;
  const narrow = typeof matchMedia === "function" && matchMedia("(max-width: 520px)").matches;
  return !el.closest(".tv-mode") && !el.querySelector(":scope > .tv-leave") && !narrow;
}

/**
 * The controller's look on (a controller pressed) or off (the mouse moved): on the next frame, so the press's own work
 * (the focus moving, the page scrolling) is done and the bar's slide runs alone.
 */
export function setPadLook(on: boolean) {
  const waiting = asked !== null;
  asked = on;
  if (!waiting) requestAnimationFrame(() => {
    const want = asked!;
    asked = null;
    turn(want);
  });
}

function turn(on: boolean) {
  const el = bar();
  if (!el || el.hasAttribute("data-pad-look") === on) return;
  if (on && (el.closest(".tv-mode") || el.querySelector(":scope > .tv-leave") || matchMedia("(max-width: 520px)").matches)) return;
  const items = [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.matches(".window-controls, .topbar-slider"));
  const before = new Map(items.map((c) => [c, c.getBoundingClientRect()]));
  const open = el.querySelector<HTMLElement>(OPEN);
  const openWas = open?.getBoundingClientRect();
  el.toggleAttribute("data-pad-look", on);
  // The focus on one of its pages as the controller takes over: taken again, so spatial.ts sends it on into the page.
  const at = document.activeElement as HTMLElement | null;
  if (on && at && el.contains(at) && at.matches("nav button, .page-button")) (at.blur(), at.focus());
  if (on) {
    centre(el);
    watch(el);
  } else {
    unwatch();
    el.style.removeProperty("--pad-l");
    el.style.removeProperty("--pad-r");
    el.style.removeProperty("--pages-shift");
    slider(el, false);
  }
  const animate = !still();
  if (on) sliding = animate;
  // Everything measured where it ends, before anything moves: the line set there at once.
  const end = on ? slider(el, false) : undefined;
  if (!animate) return;
  const moves: Animation[] = [];
  // Each from where it was: the pages sliding there, the rest fading out where they were and in where they go.
  const z = zoom();
  for (const c of items) {
    const was = before.get(c)!;
    const now = c.getBoundingClientRect();
    const [dx, dy] = [(was.left - now.left) / z, (was.top - now.top) / z];
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    const from = `translate(${dx}px, ${dy}px)`;
    if (c.matches(PAGES) || c.matches(".brand")) moves.push(c.animate([{ transform: from }, { transform: "none" }], { duration: SLIDE, easing: EASE }));
    else
      moves.push(c.animate(
        [
          { opacity: 1, transform: from },
          { opacity: 0, transform: from, offset: 0.4 },
          { opacity: 0, transform: "none", offset: 0.5 },
          { opacity: 1, transform: "none" },
        ],
        { duration: FADE, easing: "ease" },
      ));
  }
  if (!on) return;
  // The line under the open page slides with it, in the same movement, fading in as it goes.
  if (end && open && openWas) {
    const now = open.getBoundingClientRect();
    const [dx, dy] = [(openWas.left - now.left) / z, (openWas.top - now.top) / z];
    const sx = `scaleX(${end.scale})`;
    const to = `translate(${end.x}px, ${end.y}px) ${sx}`;
    const from = `translate(${end.x + dx}px, ${end.y + dy}px) ${sx}`;
    moves.push(end.line.animate(
      [
        { transform: from, opacity: 0 },
        { transform: `translate(${end.x + dx * 0.7}px, ${end.y + dy * 0.7}px) ${sx}`, opacity: 1, offset: 0.3 },
        { transform: to, opacity: 1 },
      ],
      { duration: SLIDE, easing: EASE },
    ));
  }
  // Done: the line where the open page is now (the same place, unless the page changed meanwhile).
  void Promise.allSettled(moves.map((m) => m.finished)).then(() => {
    sliding = false;
    if (el.hasAttribute("data-pad-look")) slider(el, true);
  });
}
