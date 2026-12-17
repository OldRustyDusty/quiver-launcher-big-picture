/**
 * The page's scrollbar drawn over the page, not beside it: the page as wide with one as without (an app's page, long, and
 * the Single row layout, which doesn't scroll), so nothing shifts sideways going from one to the other, and the page's
 * banner and the rest run out to the window's edge under it. The page's own scrollbar is hidden (app.css's
 * .page-scrollbar). A slim bar at the window's right, as long as the page is to the part shown; it can be dragged.
 */
export function overlayScrollbar(main: HTMLElement): () => void {
  const shell = main.parentElement;
  if (!shell) return () => {};
  const bar = Object.assign(document.createElement("div"), {
    className:
      "page-scrollbar page-scrollbar-off absolute top-0 right-[3px] z-[5] w-[6px] rounded-full bg-line-strong transition-colors duration-150 hover:bg-muted data-[held]:bg-accent [&.page-scrollbar-off]:hidden",
  });
  bar.setAttribute("aria-hidden", "true");
  shell.append(bar);
  let frame = 0;
  const place = () => {
    frame = 0;
    const { scrollHeight: total, clientHeight: shown, scrollTop: at } = main;
    // Nothing to scroll, or a page that doesn't (Single row): none (a class, not `hidden`, which triggers :has([hidden]) restyles).
    if (total <= shown + 1 || getComputedStyle(main).overflowY === "hidden") return void bar.classList.add("page-scrollbar-off");
    bar.classList.remove("page-scrollbar-off");
    const tall = Math.max(32, (shown * shown) / total);
    bar.style.height = `${tall}px`;
    bar.style.transform = `translateY(${main.offsetTop + (at / (total - shown)) * (shown - tall)}px)`;
  };
  const later = () => {
    if (!frame) frame = requestAnimationFrame(place);
  };
  main.addEventListener("scroll", later, { passive: true });
  // As the page or what's on it changes size, and as pages come and go.
  const sized = new ResizeObserver(later);
  const watch = () => {
    sized.observe(main);
    for (const el of main.children) sized.observe(el);
  };
  watch();
  const changed = new MutationObserver(() => (watch(), later()));
  changed.observe(main, { childList: true, attributes: true, attributeFilter: ["style", "class"] });
  // Dragged: the page scrolled as far, in its own length, as the bar is moved in the window's.
  let grab: { y: number; at: number } | null = null;
  const down = (e: PointerEvent) => {
    grab = { y: e.clientY, at: main.scrollTop };
    bar.setPointerCapture(e.pointerId);
    bar.dataset.held = "";
    e.preventDefault();
  };
  const move = (e: PointerEvent) => {
    if (!grab) return;
    const { scrollHeight: total, clientHeight: shown } = main;
    const tall = bar.offsetHeight;
    // The screen's pixels against the page's (the interface size, zoom.ts).
    const z = bar.getBoundingClientRect().height / tall || 1;
    main.scrollTop = grab.at + ((e.clientY - grab.y) / z) * ((total - shown) / Math.max(1, shown - tall));
  };
  const drop = () => {
    grab = null;
    delete bar.dataset.held;
  };
  bar.addEventListener("pointerdown", down);
  bar.addEventListener("pointermove", move);
  bar.addEventListener("pointerup", drop);
  bar.addEventListener("pointercancel", drop);
  place();
  return () => {
    cancelAnimationFrame(frame);
    main.removeEventListener("scroll", later);
    sized.disconnect();
    changed.disconnect();
    bar.remove();
  };
}
