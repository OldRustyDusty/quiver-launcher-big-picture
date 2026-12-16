/**
 * A picture of the player's behind the library's grid, as Quiver Launcher 3 had: one image they pick in Settings, at
 * their opacity. It fills the window under the top bar and stays put as the cards scroll over it. The Sidebar layout,
 * Browse and an app's page have their own backgrounds.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { native } from "./native";
import { useLauncher, type Settings } from "./store";
import { groupColor } from "./group";

export const DEFAULT_BACKGROUND_OPACITY = 0.3;
/** The picture at full strength (100%): past this, a bright picture is too strong for the library's words over it. */
export const PICTURE_OPACITY = 0.6;

/**
 * How strongly the background shows, 0 to 3: the Background section's Opacity slider (0, 33, 67 or 100%). Before it,
 * a picture had an opacity of its own, which comes to the nearest step.
 */
export function backgroundLevel(s: Pick<Settings, "libraryBackgroundLevel" | "libraryBackgroundOpacity">) {
  if (typeof s.libraryBackgroundLevel === "number") return Math.max(0, Math.min(3, Math.round(s.libraryBackgroundLevel)));
  if (typeof s.libraryBackgroundOpacity === "number") return Math.max(1, Math.min(3, Math.round((s.libraryBackgroundOpacity / PICTURE_OPACITY) * 3)));
  return 1;
}

// Read once: the library goes each time Browse opens, and comes back with its picture already there.
let read: { path: string; image: Promise<string>; url?: string } | null = null;

function imageAt(path: string) {
  if (read?.path === path) return read.image;
  const old = read;
  const image = native.readBackground(path).then((bytes) => URL.createObjectURL(new Blob([bytes])));
  const reading = { path, image } as NonNullable<typeof read>;
  read = reading;
  // Moved or deleted, most likely: looked for again next time, as it may be back.
  image.then(
    (url) => void (reading.url = url),
    () => void (read === reading && (read = null)),
  );
  if (old?.url) URL.revokeObjectURL(old.url);
  return image;
}

/** The picture at `path`, to show: undefined until it's read (or with none), null if it can't be. */
export function useBackgroundImage(path?: string) {
  const known = () => (path && read?.path === path ? read.url : undefined);
  const [loaded, setLoaded] = useState<{ path: string; url: string | null }>();
  useEffect(() => {
    if (!path || known()) return;
    let live = true;
    imageAt(path).then(
      (url) => live && setLoaded({ path, url }),
      () => live && setLoaded({ path, url: null }),
    );
    return () => void (live = false);
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  return known() ?? (loaded?.path === path ? loaded?.url : undefined);
}

/** How fast the background moves, as the Speed slider's 4 steps: a factor of the speed it was made at (step 1). */
const SPEEDS = [0.5, 1, 1.6, 2.4];
export const backgroundSpeed = (s: Pick<Settings, "libraryBackgroundSpeed">) => {
  const step = typeof s.libraryBackgroundSpeed === "number" ? Math.max(0, Math.min(3, Math.round(s.libraryBackgroundSpeed))) : 1;
  return { step, factor: SPEEDS[step] };
};

/** The bubbles' and waves' colour: the one picked (a group colour, not Transparent), else the accent (undefined). */
export const backgroundTint = (s: Pick<Settings, "libraryBackgroundColor">) => {
  const hex = groupColor(s.libraryBackgroundColor);
  return hex && hex !== "transparent" ? hex : undefined;
};

/** The bubbles' and waves' colour taken from a picture instead: the card's under the pointer or the focus, or the banner's showing. */
export const backgroundFollows = (s: Pick<Settings, "libraryBackgroundColor">) =>
  s.libraryBackgroundColor === "card" || s.libraryBackgroundColor === "banner" ? s.libraryBackgroundColor : undefined;

/**
 * A picture's colours over the whole window: drawn tiny and stretched (smoothly) to the window's size, so only its colour
 * fields are left, softly blending. Never read back, so any site's picture will do.
 */
function picturePaint(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const small = document.createElement("canvas");
  [small.width, small.height] = [16, 9];
  const g = small.getContext("2d");
  if (!g || !img.naturalWidth) return null;
  // As the picture would cover the window: its middle, cut to the window's shape.
  const scale = Math.max(16 / img.naturalWidth, 9 / img.naturalHeight);
  const [dw, dh] = [img.naturalWidth * scale, img.naturalHeight * scale];
  g.drawImage(img, (16 - dw) / 2, (9 - dh) / 2, dw, dh);
  const paint = ctx.createPattern(small, "no-repeat");
  paint?.setTransform(new DOMMatrix().scale(w / 16, h / 9));
  return paint;
}

/** Which of the Background section's choices is picked: off by default, unless a picture was already chosen. */
export const backgroundMode = (s: Pick<Settings, "libraryBackground" | "libraryBackgroundEffect">) => s.libraryBackgroundEffect ?? (s.libraryBackground ? "picture" : "off");

/** Behind everything in the page, over the window's own background (app.css). */
export function LibraryBackground() {
  const { settings } = useLauncher();
  const level = backgroundLevel(settings);
  // At 0%, nothing to draw.
  const effect = level ? backgroundMode(settings) : "off";
  const url = useBackgroundImage(effect === "picture" ? settings.libraryBackground : undefined);
  /** The Opacity slider's, over the whole layer: each at 100% is as strong as it's made to be. */
  const strength = level / 3;
  // While something's behind the grid, the groups' see-through boxes get a solid base, so it shows behind them, not through (app.css).
  const behind = Boolean(url) || effect === "bubbles" || effect === "waves" || effect === "game";
  useEffect(() => {
    if (!behind) return;
    document.documentElement.dataset.libraryBehind = "";
    return () => void delete document.documentElement.dataset.libraryBehind;
  }, [behind]);
  return (
    <>
      {url && (
        <div className="library-background pointer-events-none fixed inset-0 z-[-1] overflow-hidden will-change-transform" aria-hidden="true" style={{ opacity: strength }}>
          <img src={url} alt="" className="block size-full object-cover" style={{ opacity: PICTURE_OPACITY }} />
        </div>
      )}
      {(effect === "bubbles" || effect === "waves") && <Drawn effect={effect} strength={strength} speed={backgroundSpeed(settings).factor} tint={backgroundTint(settings)} follow={backgroundFollows(settings)} />}
      {effect === "game" && <GameColours strength={strength} speed={backgroundSpeed(settings)} mode={settings.libraryBackgroundGames ?? "hover"} />}
    </>
  );
}

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A colour's hue, in degrees: the canvas reads it out as #rrggbb (or rgba()), whatever CSS form it came in. */
export function accentHue(ctx: Pick<CanvasRenderingContext2D, "fillStyle">, colour: string) {
  ctx.fillStyle = colour;
  const c = String(ctx.fillStyle);
  const [r, g, b] = c.startsWith("#") ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) : (c.match(/[\d.]+/g) ?? ["76", "141", "255"]).slice(0, 3).map((n) => Number(n) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 220;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/**
 * Bubbles rising and swaying, or a few big slow uneven waves across the middle: drawn on a canvas in the accent colour, about
 * 30 times a second, so nothing in the page restyles. Still with Reduce motion; nothing drawn while the window's hidden.
 */
function Drawn({ effect, strength, speed, tint, follow }: { effect: "bubbles" | "waves"; strength: number; speed: number; tint?: string; follow?: "card" | "banner" }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Read each frame, so a new speed carries on from where things are, with no jump.
  const pace = useRef(speed);
  pace.current = speed;
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const colour = tint ?? (getComputedStyle(el).getPropertyValue("--accent").trim() || "#4c8dff");
    let w = 0;
    let h = 0;
    const size = () => {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      w = innerWidth;
      h = innerHeight;
      el.width = Math.round(w * ratio);
      el.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    size();
    const bubbles = Array.from({ length: 26 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 6 + Math.random() ** 2 * 34,
      rise: 0.012 + Math.random() * 0.025,
      sway: 10 + Math.random() * 30,
      speed: 0.4 + Math.random() * 0.8,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.06 + Math.random() * 0.12,
    }));
    // The accent's hue, for the waves' own: each a little off it, and shifting from its top to its bottom.
    const hue = accentHue(ctx, colour);
    // Following a card's or the banner's colours: its picture's paint, the one before fading out as it fades in.
    let paints: { img: HTMLImageElement; src: string; fill: CanvasPattern | null }[] = [];
    let mix = 1;
    // Three waves: the first coloured all the way to the window's bottom, under the swell of its top edge, so the bottom
    // half is coloured and the top half dark; then two bands across the middle whose edges swell together, gently. Each
    // has its thickness, two low swells of its own (as parts of the window's height), how slowly each moves, and its
    // colours: brighter at its top, darker at its bottom, its hue turning from `top` to `bottom` (degrees off the accent).
    const waves = [
      { mid: 0.6, thick: 0.2, a: 0.03, f: 0.5, s: 0.025, a2: 0.012, f2: 1.3, s2: -0.035, alpha: 0.5, toBottom: true, top: -12, bottom: 28 },
      { mid: 0.47, thick: 0.18, a: 0.035, f: 0.7, s: 0.03, a2: 0.012, f2: 1.6, s2: -0.04, alpha: 0.3, toBottom: false, top: 18, bottom: -16 },
      { mid: 0.53, thick: 0.11, a: 0.028, f: 0.9, s: -0.035, a2: 0.01, f2: 2.1, s2: 0.045, alpha: 0.36, toBottom: false, top: -30, bottom: 8 },
    ];
    const edge = (v: (typeof waves)[number], u: number, s: number, side: number) =>
      side > 0 && v.toBottom
        ? h
        : (v.mid + (side * v.thick) / 2) * h +
          Math.sin(u * Math.PI * 2 * v.f + s * v.s * 2 * Math.PI) * v.a * h +
          Math.sin(u * Math.PI * 2 * v.f2 + s * v.s2 * 2 * Math.PI + 1.7) * v.a2 * h;
    // Each wave's gradient, from the highest its top edge goes to the lowest its bottom one does; made again on a resize.
    const fills = () =>
      waves.map((v) => {
        const top = (v.mid - v.thick / 2 - v.a - v.a2) * h;
        const bottom = v.toBottom ? h : (v.mid + v.thick / 2 + v.a + v.a2) * h;
        const g = ctx.createLinearGradient(0, top, 0, bottom);
        g.addColorStop(0, `hsl(${hue + v.top} 85% 62%)`);
        g.addColorStop(1, `hsl(${hue + v.bottom} 75% 22%)`);
        return g;
      });
    let gradients = fills();
    const draw = (time: number) => {
      const s = time / 1000;
      ctx.clearRect(0, 0, w, h);
      if (mix < 1) mix = Math.min(1, mix + 0.04);
      if (mix === 1 && paints.length > 1) paints = paints.slice(-1);
      // Each shape once in its own colour, or following a picture, in the last picture's paint and the new one's over it.
      const layers: [CanvasPattern | string | null, number][] = follow ? paints.map((p, i) => [p.fill, i === paints.length - 1 ? mix : 1 - mix]) : [[null, 1]];
      if (follow && !paints.length) layers.push([colour, 1]);
      for (const [fill, share] of layers) {
        if (!share) continue;
        if (effect === "bubbles") {
          ctx.fillStyle = fill ?? colour;
          for (const b of bubbles) {
            const y = (((b.y - s * b.rise) % 1) + 1) % 1;
            const x = b.x * w + Math.sin(s * b.speed + b.phase) * b.sway;
            ctx.beginPath();
            ctx.arc(x, y * (h + 2 * b.r) - b.r, b.r, 0, Math.PI * 2);
            ctx.globalAlpha = b.alpha * (follow ? 2.5 : 1) * share;
            ctx.fill();
          }
        } else {
          for (const [i, v] of waves.entries()) {
            ctx.fillStyle = fill ?? gradients[i];
            ctx.beginPath();
            for (let x = 0; x <= w + 16; x += 16) ctx.lineTo(x, edge(v, x / w, s, -1));
            for (let x = Math.ceil((w + 16) / 16) * 16; x >= 0; x -= 16) ctx.lineTo(x, edge(v, x / w, s, 1));
            ctx.closePath();
            ctx.globalAlpha = v.alpha * share;
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    };
    let frame = 0;
    let last = 0;
    // Its own clock, run at the Speed slider's pace: a frame's time times the speed, at most a tenth of a second at once
    // (back from a hidden window), so it moves on smoothly whatever the speed and wherever it's changed.
    let clock = 0;
    let before = 0;
    const tick = (time: number) => {
      frame = requestAnimationFrame(tick);
      if (time - last < 33) return;
      last = time;
      if (before) clock += Math.min(100, time - before) * pace.current;
      before = time;
      draw(clock);
    };
    const resized = () => {
      size();
      gradients = fills();
      paints = paints.map((p) => ({ ...p, fill: picturePaint(ctx, p.img, w, h) }));
      draw(clock);
    };
    addEventListener("resize", resized);
    // The card's: the one under the pointer or the focus (the big one in Single row, else the first, to start). The
    // banner's: the slide showing, looked at as it turns.
    const take = (img: HTMLImageElement | null | undefined) => {
      if (!img?.complete || !img.naturalWidth || paints.at(-1)?.src === (img.currentSrc || img.src)) return;
      paints = [...paints.slice(-1), { img, src: img.currentSrc || img.src, fill: picturePaint(ctx, img, w, h) }];
      mix = paints.length > 1 && !still() ? 0 : 1;
      if (still()) draw(clock);
    };
    const cardImg = (el: EventTarget | null) => (el instanceof Element ? el.closest(".library-tile")?.querySelector<HTMLImageElement>(".card-cover img") : null);
    const onCard = (e: Event) => take(cardImg(e.target));
    let banner = 0;
    if (follow === "card") {
      // To start: the big card's (Single row), else the first; again till its picture has loaded.
      const first = () => {
        if (paints.length) return void (clearInterval(banner), (banner = 0));
        take(document.querySelector<HTMLImageElement>(".library-tile[data-grown] .card-cover img, .library-tile .card-cover img"));
        if (paints.length) (clearInterval(banner), (banner = 0));
      };
      first();
      if (!paints.length) banner = window.setInterval(first, 500);
      document.addEventListener("pointerover", onCard, { passive: true });
      document.addEventListener("focusin", onCard);
    } else if (follow === "banner") {
      const look = () => {
        const img = document.querySelector<HTMLImageElement>(".banner-slide[data-current] img, .continue img");
        if (img?.complete && img.naturalWidth) take(img);
      };
      look();
      banner = window.setInterval(look, 500);
    }
    if (still()) draw(0);
    else frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("resize", resized);
      document.removeEventListener("pointerover", onCard);
      document.removeEventListener("focusin", onCard);
      clearInterval(banner);
    };
  }, [effect, tint, follow]);
  return (
    // Made to be as strong at 67% as it was before there was a slider: at 100%, half as strong again.
    <div className="library-background pointer-events-none fixed inset-0 z-[-1] overflow-hidden will-change-transform" aria-hidden="true" style={{ opacity: Math.min(1, strength * 1.5) }}>
      <canvas ref={canvas} className="block size-full" />
    </div>
  );
}

/** How long the colours stay once the pointer leaves the games, before they slowly go. */
const LINGER = 5000;
/** How long the colours take to fade back to the page's own (app.css's .library-glow). */
const FADE_OUT = 250;

/**
 * The colours of the game under the pointer or the focus, its cover blurred over the whole window. A new one fades in
 * slowly over the last once its picture's ready, which goes only after, so the colours shift from one game to the next
 * with nothing dark between. Off the games for a few seconds, they slowly fade back to neutral. Kept here, so a hover
 * changes this alone.
 */
/**
 * Auto: how long each game stays before the next, at each of Speed's steps, as if a pointer moved to another card that
 * often: every 5 seconds at Slow down to every second at the fastest. Its fades are On hover's, at their usual speed.
 */
const AUTO_EVERY = [5000, 3500, 2000, 1000];

function GameColours({ strength, speed: { step, factor }, mode }: { strength: number; speed: { step: number; factor: number }; mode: "hover" | "auto" | "banner" }) {
  const auto = mode === "auto";
  // On hover, Speed sets how fast the colours fade; in Auto, how often the next game comes (its fades at the usual speed).
  // Banner: at the banner's own pace, whatever Speed says (app.css).
  const fadeSpeed = auto || mode === "banner" ? 1 : factor;
  const pace = useRef(fadeSpeed);
  pace.current = fadeSpeed;
  const every = useRef(AUTO_EVERY[step]);
  every.current = AUTO_EVERY[step];
  const nextId = useRef(0);
  const [layers, setLayers] = useState<{ src: string; id: number; ready?: true }[]>([]);
  const [faded, setFaded] = useState(false);
  // Auto: every game in the library in turn, in a shuffled order, a new one as often as Speed says; not the pointer's.
  useEffect(() => {
    if (!auto) return;
    let order: string[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const covers = () => {
      const all = [...new Set([...document.querySelectorAll<HTMLImageElement>(".library-tile .card-cover img")].map((img) => img.currentSrc || img.src).filter(Boolean))];
      for (let i = all.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [all[i], all[j]] = [all[j], all[i]];
      }
      return all;
    };
    const next = () => {
      if (!order.length) order = covers();
      const src = order.shift();
      if (src) {
        setFaded(false);
        setLayers((l) => {
          const more = [...l, { src, id: ++nextId.current }];
          return more.length > 5 ? [more[0], ...more.slice(-4)] : more;
        });
      }
      timer = setTimeout(next, order.length || covers().length ? every.current : 1000);
    };
    // A moment for the library's cards to be drawn first.
    timer = setTimeout(next, 300);
    return () => clearTimeout(timer);
  }, [auto]);
  // Banner: the colours of the banner showing at the top of the library, following it as it turns; back to neutral without one.
  useEffect(() => {
    if (mode !== "banner") return;
    let now: string | undefined;
    let clear: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      const slide = document.querySelector(".banner-slide[data-current]");
      const img = slide?.querySelector<HTMLImageElement>("img");
      // Its picture not loaded yet (or swapping to another copy of it): the colours wait for it, rather than going by way of
      // a picture that isn't the one that shows.
      if (img && !(img.complete && img.naturalWidth)) return;
      const src = img ? img.currentSrc || img.src : undefined;
      if (src === now) return;
      now = src;
      clearTimeout(clear);
      if (!src) {
        setFaded(true);
        clear = setTimeout(() => setLayers([]), FADE_OUT / pace.current);
        return;
      }
      setFaded(false);
      setLayers((l) => {
        const next = [...l, { src, id: ++nextId.current }];
        return next.length > 5 ? [next[0], ...next.slice(-4)] : next;
      });
    };
    look();
    // The moment the banner turns, so its colours fade along with it; and a few times a second, for a picture loading
    // late, and the banners coming and going with the page.
    const turned = new MutationObserver(look);
    turned.observe(document.body, { subtree: true, attributeFilter: ["data-current"] });
    const timer = setInterval(look, 400);
    return () => {
      turned.disconnect();
      clearInterval(timer);
      clearTimeout(clear);
    };
  }, [mode]);
  useEffect(() => {
    if (mode !== "hover") return;
    let now: string | undefined;
    let leave: ReturnType<typeof setTimeout> | undefined;
    let clear: ReturnType<typeof setTimeout> | undefined;
    // A card the pointer only passes over on its way doesn't start its colours: they wait till it rests a moment.
    let rest: ReturnType<typeof setTimeout> | undefined;
    const over = (e: Event) => {
      const img = (e.target as Element | null)?.closest?.(".library-tile")?.querySelector<HTMLImageElement>(".card-cover img");
      const src = img?.currentSrc || img?.src;
      clearTimeout(rest);
      if (!src) {
        // Off the games: after a while, back to neutral; then the pictures go too.
        if (now && !leave)
          leave = setTimeout(() => {
            now = undefined;
            setFaded(true);
            clear = setTimeout(() => setLayers([]), FADE_OUT / pace.current);
          }, LINGER);
        return;
      }
      clearTimeout(leave);
      leave = undefined;
      clearTimeout(clear);
      setFaded(false);
      if (src === now) return;
      rest = setTimeout(() => {
        now = src;
        // On top of all there is, whether they've finished fading in or not, so the colours move on from where they are.
        // A few at most: the lowest, under all the rest, goes first.
        // Past that, one in the middle goes, never the lowest, which may be all that shows yet: no flash of the page.
        setLayers((l) => {
          const next = [...l, { src, id: ++nextId.current }];
          return next.length > 5 ? [next[0], ...next.slice(-4)] : next;
        });
      }, 75);
    };
    document.addEventListener("pointerover", over, { passive: true });
    document.addEventListener("focusin", over);
    return () => {
      clearTimeout(leave);
      clearTimeout(clear);
      clearTimeout(rest);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", over);
    };
  }, [mode]);
  return (
    <div
      className={`library-background library-glow pointer-events-none fixed inset-0 z-[-1] overflow-hidden will-change-transform transition-opacity ease-[cubic-bezier(0.65,0,0.35,1)] ${
        faded
          ? "opacity-0 [transition-duration:calc(0.25s/var(--bg-speed,1))]"
          : "opacity-[calc(0.525*var(--strength,0.667))] [transition-duration:calc(0.375s/var(--bg-speed,1))]"
      }`}
      aria-hidden="true"
      data-faded={faded || undefined}
      data-auto={auto || undefined}
      data-banner={mode === "banner" || undefined}
      // Auto: each cover fades in over the whole time till the next, so one always flows into the next, never resting (app.css).
      style={{ "--strength": strength, "--bg-speed": fadeSpeed, ...(auto ? { "--glow-fade": `${AUTO_EVERY[step]}ms` } : {}) } as CSSProperties}
    >
      {layers.map((layer) => (
        <img
          key={layer.id}
          src={layer.src}
          alt=""
          className={`absolute -inset-[15%] block h-[130%] w-[130%] object-cover blur-[90px] saturate-[1.6] ${
            layer.ready
              ? `opacity-100 motion-reduce:[animation-duration:0.01s] ${
                  auto
                    ? "[animation:library-glow-in_var(--glow-fade,3.5s)_cubic-bezier(0.45,0,0.55,1)_both,library-glow-drift_18s_ease-in-out_both]"
                    : mode === "banner"
                      ? "[animation:library-glow-in_0.6s_ease_both]"
                      : "[animation:library-glow-in_calc(0.55s/var(--bg-speed,1))_cubic-bezier(0.65,0,0.35,1)_both]"
                }`
              : "opacity-0"
          }`}
          data-ready={layer.ready ? "" : undefined}
          onLoad={() => setLayers((l) => l.map((x) => (x.id === layer.id ? { ...x, ready: true } : x)))}
          // Faded all the way in: the ones under it are hidden, so they can go. (An animation, not a transition: a cover
          // already loaded is ready before it's first drawn, which would skip a transition.)
          onAnimationEnd={(e) => e.animationName === "library-glow-in" && setLayers((l) => l.slice(Math.max(0, l.findIndex((x) => x.id === layer.id))))}
          // Auto: each drifts its own way as it shows.
          style={auto ? ({ "--dx": `${(layer.id % 3) - 1}`, "--dy": `${((layer.id >> 1) % 3) - 1}` } as CSSProperties) : undefined}
        />
      ))}
    </div>
  );
}
