// Opt-in local MCP bridge for Quiver Launcher (injected only when QUIVER_TEST_CONTROL_TOKEN is set).
(() => {
  if (window.__quiverTestControl) return;

  const MAX_LOGS = 200;
  const logs = [];
  const pushLog = (level, message) => {
    logs.push({ at: Date.now(), level, message: String(message ?? "").slice(0, 2000) });
    if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS);
  };

  const origError = console.error.bind(console);
  console.error = (...args) => {
    pushLog("console.error", args.map((a) => (a instanceof Error ? a.stack || a.message : typeof a === "object" ? safeJson(a) : String(a))).join(" "));
    return origError(...args);
  };
  const origWarn = console.warn.bind(console);
  console.warn = (...args) => {
    pushLog("console.warn", args.map((a) => (typeof a === "object" ? safeJson(a) : String(a))).join(" "));
    return origWarn(...args);
  };
  window.addEventListener("error", (e) => {
    pushLog("window.error", `${e.message || "error"} (${e.filename || ""}:${e.lineno || 0})`);
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason;
    pushLog("unhandledrejection", r instanceof Error ? r.stack || r.message : String(r));
  });

  function safeJson(v) {
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  }

  let refMap = new Map();

  const INTERACTIVE =
    'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="switch"], [role="checkbox"], [role="option"], [tabindex]:not([tabindex="-1"])';

  function visible(el) {
    if (!el || !el.isConnected) return false;
    if (el.closest("[hidden], [inert]")) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function cleanText(s, max = 140) {
    return (s || "").replace(/\s+/g, " ").trim().slice(0, max);
  }

  function labelOf(el) {
    return (
      cleanText(el.getAttribute("aria-label")) ||
      cleanText(el.innerText || el.textContent) ||
      cleanText(el.getAttribute("placeholder")) ||
      cleanText(el.getAttribute("title")) ||
      cleanText(el.getAttribute("data-tip")) ||
      cleanText(el.value)
    );
  }

  function activeScope() {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(visible);
    if (dialogs.length) return { kind: "dialog", el: dialogs[dialogs.length - 1] };
    const layer = [...document.querySelectorAll(".page-layer")].find((l) => !l.hidden && visible(l));
    if (layer) return { kind: "page", el: layer };
    return { kind: "root", el: document.body };
  }

  function snapshot(args = {}) {
    const includeTopbar = args.includeTopbar !== false;
    const scope = activeScope();
    refMap = new Map();
    let nextRef = 1;

    const addControls = (root, out, limit = 250) => {
      if (!root) return;
      for (const el of root.querySelectorAll(INTERACTIVE)) {
        if (out.length >= limit) break;
        if (!visible(el)) continue;
        if (scope.kind === "page" && !includeTopbar && el.closest(".topbar")) continue;
        const ref = `e${nextRef++}`;
        refMap.set(ref, el);
        const r = el.getBoundingClientRect();
        const item = {
          ref,
          tag: el.tagName.toLowerCase(),
          label: labelOf(el),
          rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
        };
        const role = el.getAttribute("role");
        if (role) item.role = role;
        if (el.disabled || el.getAttribute("aria-disabled") === "true") item.disabled = true;
        if (el.getAttribute("aria-selected") === "true") item.selected = true;
        if (el.getAttribute("aria-current")) item.current = el.getAttribute("aria-current");
        if (el.getAttribute("aria-pressed") === "true") item.pressed = true;
        if (el.getAttribute("aria-expanded") !== null) item.expanded = el.getAttribute("aria-expanded") === "true";
        if (el.type === "checkbox" || el.type === "radio") item.checked = Boolean(el.checked);
        if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") {
          item.value = cleanText(String(el.value ?? ""), 120);
        }
        const slug = el.closest("article[data-slug]")?.getAttribute("data-slug");
        if (slug) item.slug = slug;
        out.push(item);
      }
    };

    const controls = [];
    if (scope.kind !== "dialog" && includeTopbar) {
      addControls(document.querySelector(".topbar"), controls, 40);
    }
    addControls(scope.el, controls, 260);

    const headings = [...scope.el.querySelectorAll("h1, h2, h3")]
      .filter(visible)
      .slice(0, 40)
      .map((h) => ({ level: h.tagName.toLowerCase(), text: cleanText(h.innerText || h.textContent, 120) }))
      .filter((h) => h.text);

    const alerts = [...document.querySelectorAll('[role="alert"], .job-error, .error-banner, .notice')]
      .filter(visible)
      .slice(0, 12)
      .map((a) => cleanText(a.innerText || a.textContent, 200))
      .filter(Boolean);

    const main = document.querySelector(".shell > main");
    const activeTab = document.querySelector('.detail-tabs [role="tab"][aria-selected="true"], .settings-nav [aria-current="page"], .topbar [aria-current="page"]');
    const html = document.documentElement;

    return {
      scope: scope.kind,
      theme: html.getAttribute("data-theme") || "dark",
      tv: Boolean(document.querySelector("[data-tv]")),
      viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
      scroll: main
        ? {
            top: Math.round(main.scrollTop),
            height: Math.round(main.scrollHeight),
            clientHeight: Math.round(main.clientHeight),
            overflowX: Math.max(0, Math.round(main.scrollWidth - main.clientWidth)),
          }
        : null,
      activeTab: activeTab ? labelOf(activeTab) : null,
      headings,
      alerts,
      controlCount: controls.length,
      controls,
    };
  }

  function resolveTarget(args = {}) {
    if (args.ref) {
      const el = refMap.get(args.ref);
      if (!el || !el.isConnected) throw new Error(`Ref "${args.ref}" is stale or missing; call ui_snapshot again.`);
      return el;
    }
    if (args.selector) {
      const all = [...document.querySelectorAll(args.selector)];
      const match = all.find(visible) || all[0];
      if (!match) throw new Error(`No element matched selector: ${args.selector}`);
      return match;
    }
    if (args.text) {
      const needle = String(args.text).toLowerCase();
      const exact = Boolean(args.exact);
      const scope = activeScope().el;
      const pool = [...scope.querySelectorAll(INTERACTIVE), ...(document.querySelector(".topbar")?.querySelectorAll(INTERACTIVE) ?? [])];
      const match = pool.find((el) => {
        if (!visible(el)) return false;
        const lbl = labelOf(el).toLowerCase();
        return exact ? lbl === needle : lbl.includes(needle);
      });
      if (!match) throw new Error(`No visible control matched text: "${args.text}"`);
      return match;
    }
    throw new Error("Provide one of: ref, selector, or text.");
  }

  function clickEl(args = {}) {
    const el = resolveTarget(args);
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    if (args.rightClick) {
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    } else if (args.doubleClick) {
      el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, button: 0 }));
    } else {
      el.click();
    }
    return { clicked: labelOf(el) || el.tagName.toLowerCase() };
  }

  function typeEl(args = {}) {
    const el = resolveTarget(args);
    const text = String(args.text ?? "");
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    el.focus();
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    const next = args.append ? String(el.value ?? "") + text : text;
    if (setter) setter.call(el, next);
    else el.value = next;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    if (args.enter) {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      el.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
    }
    return { typed: next.length, label: labelOf(el) };
  }

  function pressKey(args = {}) {
    const key = String(args.key ?? "");
    if (!key) throw new Error("key is required");
    const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document;
    const opts = {
      key,
      bubbles: true,
      cancelable: true,
      ctrlKey: Boolean(args.ctrl),
      altKey: Boolean(args.alt),
      shiftKey: Boolean(args.shift),
      metaKey: Boolean(args.meta),
    };
    target.dispatchEvent(new KeyboardEvent("keydown", opts));
    target.dispatchEvent(new KeyboardEvent("keyup", opts));
    return { key };
  }

  async function waitFor(args = {}) {
    const timeout = Math.min(Math.max(Number(args.timeoutMs ?? 5000), 100), 15000);
    const state = args.state || "visible";
    const end = Date.now() + timeout;
    const check = () => {
      if (args.selector) {
        const el = document.querySelector(args.selector);
        if (state === "attached") return Boolean(el);
        if (state === "hidden") return !el || !visible(el);
        return Boolean(el && visible(el));
      }
      if (args.text) {
        const needle = String(args.text).toLowerCase();
        const bodyText = (activeScope().el.innerText || "").toLowerCase();
        const found = bodyText.includes(needle);
        return state === "hidden" ? !found : found;
      }
      throw new Error("Provide selector or text.");
    };
    while (Date.now() <= end) {
      if (check()) return { matched: true, state };
      await new Promise((r) => setTimeout(r, 80));
    }
    throw new Error(`Timed out after ${timeout}ms waiting for ${args.selector || args.text} to be ${state}`);
  }

  async function navigate(args = {}) {
    const done = [];
    if (args.theme === "dark" || args.theme === "light") {
      document.documentElement.dataset.theme = args.theme;
      done.push(`theme:${args.theme}`);
    }
    if (args.view === "back") {
      const back = document.querySelector(".page-layer:not([hidden]) .back-link");
      if (back && visible(back)) back.click();
      else pressKey({ key: "Escape" });
      done.push("view:back");
    } else if (args.view) {
      const map = {
        library: "Library",
        discover: "Discover",
        community: "Community",
        downloads: "Downloads",
        settings: "Settings",
      };
      const wanted = map[String(args.view).toLowerCase()] || args.view;
      // Close any open overlay page first when switching top-level views.
      const back = document.querySelector(".page-layer:not([hidden]) .back-link");
      if (back && visible(back) && ["library", "discover"].includes(String(args.view).toLowerCase())) {
        back.click();
        await new Promise((r) => setTimeout(r, 150));
      }
      const btn = [...document.querySelectorAll(".topbar button")].find((b) => visible(b) && labelOf(b).toLowerCase().includes(wanted.toLowerCase()));
      if (!btn) throw new Error(`Top bar view not found: ${args.view}`);
      btn.click();
      done.push(`view:${wanted}`);
      await new Promise((r) => setTimeout(r, 200));
    }
    if (args.slug) {
      const card = document.querySelector(`article[data-slug="${CSS.escape(args.slug)}"] .card-open`) || document.querySelector(`article[data-slug="${CSS.escape(args.slug)}"]`);
      if (!card) throw new Error(`No visible app card found for slug: ${args.slug}`);
      card.click();
      done.push(`slug:${args.slug}`);
      await new Promise((r) => setTimeout(r, 350));
    }
    if (args.tab) {
      const needle = String(args.tab).toLowerCase();
      const tab = [...document.querySelectorAll('[role="tab"], .settings-nav button')].find((b) => visible(b) && labelOf(b).toLowerCase().includes(needle));
      if (!tab) throw new Error(`Tab not found: ${args.tab}`);
      tab.click();
      done.push(`tab:${labelOf(tab)}`);
      await new Promise((r) => setTimeout(r, 200));
    }
    return { navigated: done };
  }

  async function evalJs(args = {}) {
    const expr = String(args.expression ?? "");
    if (!expr.trim()) throw new Error("expression is required");
    const fn = new Function(`return (async () => { ${expr.includes("return ") || expr.includes(";") ? expr : `return (${expr});`} })();`);
    const result = await fn();
    return result === undefined ? null : JSON.parse(JSON.stringify(result));
  }

  function scrollInfo() {
    const main = document.querySelector(".shell > main");
    if (!main) return { hasMain: false, scrollTop: 0, scrollHeight: window.innerHeight, clientHeight: window.innerHeight, topOffset: 0, dpr: window.devicePixelRatio || 1 };
    const r = main.getBoundingClientRect();
    return {
      hasMain: true,
      scrollTop: main.scrollTop,
      scrollHeight: main.scrollHeight,
      clientHeight: main.clientHeight,
      topOffset: Math.round(r.top),
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
      dpr: window.devicePixelRatio || 1,
    };
  }

  async function scrollToY(args = {}) {
    const main = document.querySelector(".shell > main");
    if (!main) return { scrollTop: 0 };
    const y = Number(args.y ?? 0);
    // Unstick sticky side rails while stitching scrolled slices so they don't repeat down the stitched PNG.
    for (const rail of document.querySelectorAll(".app-rail[data-fits]")) {
      rail.style.position = y > 0 ? "static" : "";
    }
    main.scrollTo({ top: y, behavior: "instant" });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { scrollTop: main.scrollTop };
  }

  async function runAction(action, args) {
    switch (action) {
      case "snapshot":
        return snapshot(args);
      case "click":
        return clickEl(args);
      case "type":
        return typeEl(args);
      case "key":
        return pressKey(args);
      case "navigate":
        return navigate(args);
      case "wait_for":
        return waitFor(args);
      case "eval":
        return evalJs(args);
      case "logs":
        return { logs: logs.slice(-(Number(args?.limit ?? 100))) };
      case "scroll_info":
        return scrollInfo();
      case "scroll_to":
        return scrollToY(args);
      default:
        throw new Error(`Unknown test control action: ${action}`);
    }
  }

  async function reply(id, payload) {
    try {
      await window.__TAURI_INTERNALS__.invoke("plugin:event|emit", {
        event: "quiver-tc-reply",
        payload: { id, ...payload },
      });
    } catch (e) {
      origError("[test-control] failed to emit reply:", e);
    }
  }

  window.__quiverTestControl = {
    async call(id, action, args) {
      try {
        const value = await runAction(action, args || {});
        await reply(id, { ok: true, value });
      } catch (err) {
        await reply(id, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    },
  };
})();
