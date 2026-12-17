import {
  useEffect,
  useId,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from "react";

/**
 * The basic controls of Quiver Launcher and quiverlauncher.com, styled with Tailwind CSS v4 over tokens.css: one look in
 * both. They have no words of their own: every label comes from the app, in its language.
 */

/** "main" is the view's one filled action; "neutral" every other button; "text" reads as a link; "danger" destroys something. */
export type ButtonVariant = "main" | "neutral" | "text" | "danger";

type ButtonOwn = {
  variant?: ButtonVariant;
  /** Working on what it was pressed for: it can't be pressed again, and shows `busyLabel` (such as "Installing…"). */
  busy?: boolean;
  busyLabel?: ReactNode;
  /** As wide as what it's in. */
  wide?: boolean;
};
export type ButtonProps = ButtonOwn &
  (
    | ({ href: string; disabled?: boolean } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">)
    | ({ href?: undefined } & ButtonHTMLAttributes<HTMLButtonElement>)
  );

const BUTTON_BASE =
  "ql-button inline-flex items-center justify-center gap-2 border-0 text-[13px] leading-[var(--leading-heading)] text-center cursor-pointer transition-[background,color] duration-160 [&>svg]:flex-none not-disabled:not-aria-disabled:active:translate-y-px focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:translate-none aria-disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:translate-none aria-disabled:pointer-events-none aria-busy:cursor-progress!";

const BUTTON_SURFACE = "min-h-9 px-4 py-2 rounded-[8px] font-semibold no-underline";

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  neutral: `${BUTTON_SURFACE} bg-field text-fg hover:bg-[color-mix(in_srgb,var(--fg)_10%,var(--field))] hover:text-strong`,
  main: `main ${BUTTON_SURFACE} bg-accent text-on-accent hover:bg-link hover:text-on-accent`,
  danger: `danger ${BUTTON_SURFACE} bg-field text-danger hover:bg-[color-mix(in_srgb,var(--danger)_16%,var(--field))] hover:text-danger`,
  text: "text min-h-0 p-0 rounded-[4px] bg-transparent text-link font-medium underline underline-offset-2 hover:bg-transparent hover:text-strong",
};

const FIELD_CLASS = [
  "ql-field grid gap-1 min-w-0 text-fg text-[13px]",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select,&>textarea]:w-full",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select,&>textarea]:min-w-0",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select,&>textarea]:px-3",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select,&>textarea]:border",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select,&>textarea]:border-line",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select,&>textarea]:rounded-[8px]",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select,&>textarea]:bg-field",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select,&>textarea]:text-fg",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select,&>textarea]:text-[13px]",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select,&>textarea]:outline-0",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select]:h-9",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select]:py-0",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])),&>select]:leading-[var(--leading-heading)]",
  "[&>textarea]:h-auto [&>textarea]:min-h-[72px] [&>textarea]:py-2 [&>textarea]:leading-[var(--leading-text)] [&>textarea]:resize-y",
  "[&>input:hover,&>select:hover,&>textarea:hover]:border-muted",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])):focus-visible,&>select:focus-visible,&>textarea:focus-visible]:border-accent",
  "[&>input:where(:not([type=checkbox],[type=radio],[type=range])):focus-visible,&>select:focus-visible,&>textarea:focus-visible]:shadow-[0_0_0_1px_var(--accent)]",
  "[&>input:disabled,&>select:disabled,&>textarea:disabled]:opacity-50",
  "[&>input:disabled,&>select:disabled,&>textarea:disabled]:cursor-not-allowed",
  "[&>[aria-invalid=true]]:border-danger",
].join(" ");

const PANEL_CLASS =
  "ql-panel grid content-start gap-3 min-w-0 p-4 border border-line rounded-[12px] bg-panel [&>.ql-actions]:flex [&>.ql-actions]:flex-wrap [&>.ql-actions]:justify-end [&>.ql-actions]:gap-2";

const PANEL_TITLE_CLASS =
  "ql-panel-title m-0 text-strong text-base font-semibold leading-[var(--leading-heading)] [overflow-wrap:anywhere]";

const DIALOG_CLASS =
  "ql-dialog w-[min(440px,calc(100vw-32px))] max-h-[calc(100vh-32px)] m-auto p-6 border border-line rounded-[12px] bg-panel text-fg shadow-[var(--shadow-dialog)] overflow-auto [&:not([open])]:hidden backdrop:bg-[var(--shadow)]";

const DISPLAY_CLASSES = new Set(["flex", "inline-flex", "grid", "inline-grid", "block", "inline-block", "inline", "hidden"]);
const NON_COLOR_TEXT = new Set([
  "text-left",
  "text-center",
  "text-right",
  "text-justify",
  "text-start",
  "text-end",
  "text-wrap",
  "text-nowrap",
  "text-balance",
  "text-pretty",
  "text-ellipsis",
  "text-clip",
]);
const TEXT_SIZE_RE = /^text-(?:xs|sm|base|lg|xl|\d+xl|\[(?:\d|length:|var\(--size-))/;
const NON_COLOR_BORDER_RE = /^border-(?:0|2|4|8|[xytrblse](?:-|$)|solid|dashed|dotted|double|none|collapse|separate|spacing(?:-|$))/;

function classSlots(token: string, asOverride: boolean): string[] {
  const variant = token.startsWith("hover:") ? "hover:" : "";
  if (!variant && token.includes(":")) return [];
  const base = variant ? token.slice(variant.length) : token;
  if (!variant) {
    if (DISPLAY_CLASSES.has(base)) return ["display"];
    if (base.startsWith("min-h-")) return ["min-h"];
    if (base.startsWith("gap-") && !base.startsWith("gap-x-") && !base.startsWith("gap-y-")) return ["gap"];
    if (base.startsWith("p-")) return asOverride ? ["p", "px", "py"] : ["p"];
    if (base.startsWith("px-")) return ["px"];
    if (base.startsWith("py-")) return ["py"];
    if (base.startsWith("border-") && !NON_COLOR_BORDER_RE.test(base)) return ["border-color"];
  }
  if (base.startsWith("bg-")) return [`${variant}bg`];
  if (base.startsWith("text-") && !NON_COLOR_TEXT.has(base)) {
    return [TEXT_SIZE_RE.test(base) ? `${variant}text-size` : `${variant}text-color`];
  }
  return [];
}

/** Drops default Tailwind utilities whose property slot is overridden by a caller's `className`. */
function mergeControlClasses(defaults: string, extra?: string): string {
  if (!extra) return defaults;
  const extraTokens = extra.trim().split(/\s+/).filter(Boolean);
  if (extraTokens.length === 0) return defaults;
  const taken = new Set<string>();
  for (const token of extraTokens) {
    for (const slot of classSlots(token, true)) taken.add(slot);
  }
  if (taken.size === 0) return `${defaults} ${extraTokens.join(" ")}`;
  const kept = defaults.split(/\s+/).filter((token) => !classSlots(token, false).some((slot) => taken.has(slot)));
  return [...kept, ...extraTokens].join(" ");
}

/** The class names of a button, for markup that isn't React's (a static page's links). */
export function buttonClass(variant: ButtonVariant = "neutral", extra?: { wide?: boolean; className?: string }) {
  const defaults = [BUTTON_BASE, BUTTON_VARIANT[variant], extra?.wide && "wide w-full"].filter(Boolean).join(" ");
  return mergeControlClasses(defaults, extra?.className);
}

/** A button, or with `href` a link that looks like one. */
export function Button({ variant = "neutral", busy = false, busyLabel, wide, className, children, ...rest }: ButtonProps) {
  const classes = buttonClass(variant, { wide, className });
  const content = busy && busyLabel !== undefined ? busyLabel : children;
  if (rest.href !== undefined) {
    const { disabled, href, ...anchor } = rest;
    const off = disabled || busy;
    // A link that's off keeps its place and its words, and goes nowhere.
    return (
      <a {...anchor} href={off ? undefined : href} className={classes} aria-disabled={off || undefined} aria-busy={busy || undefined}>
        {content}
      </a>
    );
  }
  const { href: _none, ...button } = rest;
  return (
    <button type="button" {...button} className={classes} disabled={button.disabled || busy} aria-busy={busy || undefined}>
      {content}
    </button>
  );
}

/**
 * A label above its control: pass the input, select or textarea as the child. `hint` sits under it, and `error`
 * takes the hint's place when something is wrong (mark the control `aria-invalid` too).
 */
export function Field({
  label,
  hint,
  error,
  className,
  children,
  ...rest
}: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode } & Omit<HTMLAttributes<HTMLLabelElement>, "children">) {
  return (
    <label {...rest} className={mergeControlClasses(FIELD_CLASS, className)}>
      <span className="ql-field-label font-medium">{label}</span>
      {children}
      {error ? (
        <span className="ql-field-error text-danger text-[12px]" role="alert">
          {error}
        </span>
      ) : (
        hint && <span className="ql-field-hint text-muted text-[12px]">{hint}</span>
      )}
    </label>
  );
}

/** A bordered section of a page, with its title if it has one. */
export function Panel({
  title,
  heading: Heading = "h3",
  className,
  children,
  ...rest
}: { title?: ReactNode; heading?: "h2" | "h3" | "h4"; children: ReactNode } & Omit<HTMLAttributes<HTMLElement>, "title">) {
  return (
    <section {...rest} className={mergeControlClasses(PANEL_CLASS, className)}>
      {title !== undefined && <Heading className={PANEL_TITLE_CLASS}>{title}</Heading>}
      {children}
    </section>
  );
}

/**
 * Asks one question: a title, a sentence, and two buttons, the main one on the right. Cancel has the focus first, so
 * Enter can't confirm by accident; Escape or a click outside cancels. While `onConfirm`'s promise is pending the
 * confirm button is busy and nothing closes the dialog.
 */
export function Dialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  busyLabel,
  tone = "main",
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: ReactNode;
  children?: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel: ReactNode;
  busyLabel?: ReactNode;
  /** "danger" when confirming destroys something. */
  tone?: "main" | "danger";
  confirmDisabled?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      // Where there's no showModal (an old webview, a test's DOM) it still shows.
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      // Named as well as implied, for the launcher's own checks for an open dialog.
      role="dialog"
      aria-modal="true"
      className={DIALOG_CLASS}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      {open && (
        <>
          <h2 id={titleId} className="ql-dialog-title m-0 mb-2 text-strong text-base font-semibold leading-[var(--leading-heading)]">
            {title}
          </h2>
          {children !== undefined && <div className="ql-dialog-body text-fg text-[14px] leading-[var(--leading-text)]">{children}</div>}
          <div className="ql-actions mt-6 flex flex-wrap justify-end gap-2">
            <Button autoFocus disabled={busy} onClick={onCancel}>
              {cancelLabel}
            </Button>
            <Button
              variant={tone}
              busy={busy}
              busyLabel={busyLabel}
              disabled={confirmDisabled}
              onClick={async () => {
                setBusy(true);
                try {
                  await onConfirm();
                } finally {
                  setBusy(false);
                }
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </>
      )}
    </dialog>
  );
}
