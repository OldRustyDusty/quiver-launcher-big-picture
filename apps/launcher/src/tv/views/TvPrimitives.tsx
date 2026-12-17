/**
 * Shared Tailwind v4 presentation classes for TV mode dialogs, lists, pills, and progress bars.
 * Inside `.tv-root`, Tailwind's `--spacing`, `--radius-*`, and `--text-*` scale linearly with `--u` (app.css).
 */

export const TV_DIALOG_BACKDROP =
  "tv-dialog-backdrop fixed inset-0 z-15 grid place-items-center bg-[#05070bcc] pb-[calc(var(--u)*54)] backdrop-blur-[min(calc(var(--u)*8),16px)] animate-[tv-fade_160ms_ease]";

export const TV_DIALOG =
  "tv-dialog w-[min(calc(var(--u)*640),92vw)] overflow-hidden rounded-2xl border border-white/12 bg-[linear-gradient(180deg,#1a2232f5,#0f141df5)] shadow-[0_calc(var(--u)*30)_calc(var(--u)*80)_#000c] animate-[tv-pop_220ms_var(--tv-ease)]";

export const TV_DIALOG_BODY =
  "tv-dialog-body flex flex-col gap-3 px-[calc(var(--u)*26)] pt-5 pb-6";

export const TV_DIALOG_BODY_AFTER_BANNER =
  "tv-dialog-body flex flex-col gap-3 px-[calc(var(--u)*26)] pt-1.5 pb-6";

export const TV_DIALOG_TITLE =
  "m-0 flex items-center gap-2.5 text-[calc(var(--u)*22)] font-bold text-strong [&>svg]:size-6 [&>svg]:flex-none [&>svg]:text-accent";

export const TV_DIALOG_LEAD =
  "tv-dialog-lead m-0 text-[calc(var(--u)*15)] text-text-2";

export const TV_DIALOG_LEAD_SMALL =
  "tv-dialog-lead small m-0 text-[calc(var(--u)*13)] text-muted";

export const TV_DIALOG_BUTTONS =
  "tv-dialog-buttons mt-1.5 flex flex-wrap gap-2.5";

export const TV_DIALOG_BUTTON =
  "inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/6 py-2 pr-3.5 pl-2 font-[inherit] text-sm font-bold text-[#e2e8f0] [.tv-root.tv-pointer_&]:cursor-pointer";

export const TV_DIALOG_BUTTON_PRIMARY =
  "tv-primary inline-flex items-center gap-2 rounded-full border border-transparent bg-white py-2 pr-3.5 pl-2 font-[inherit] text-sm font-bold text-[#0b1018] [.tv-root.tv-pointer_&]:cursor-pointer";

export const TV_ASSET_LIST =
  "tv-asset-list m-0 flex max-h-[calc(var(--u)*360)] list-none flex-col gap-1.5 overflow-y-auto p-0 [scrollbar-width:none]";

export const tvAssetItemClass = (focused: boolean) =>
  `${focused ? "focused bg-white/12 shadow-[inset_calc(var(--u)*3)_0_0_var(--accent)] text-white" : "bg-white/4 text-fg"} flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm [.tv-root.tv-pointer_&]:cursor-pointer [&>svg]:size-[calc(var(--u)*18)] [&>svg]:flex-none`;

export const TV_SETTINGS_LIST =
  "tv-settings-list mt-2.5 mb-0 max-w-[calc(var(--u)*760)] list-none overflow-y-auto p-0 [scrollbar-width:none]";

export const tvSettingsRowClass = (focused: boolean) =>
  `${focused ? "focused bg-white/10 shadow-[inset_calc(var(--u)*3)_0_0_var(--accent)] text-white" : "text-text-2"} flex items-center justify-between gap-5 rounded-lg px-[calc(var(--u)*18)] py-3 text-base font-semibold transition-colors duration-140 [.tv-root.tv-pointer_&]:cursor-pointer`;

export const tvDetailsButtonClass = (focused: boolean, primary: boolean, danger: boolean) => {
  const base =
    "tv-details-button inline-flex items-center gap-2 rounded-full border px-[calc(var(--u)*18)] py-2.5 font-[inherit] text-[calc(var(--u)*15)] font-bold transition-[background-color,transform] duration-140 [.tv-root.tv-pointer_&]:cursor-pointer [&>svg]:size-[calc(var(--u)*18)]";
  if (focused && danger) {
    return `${base} focused danger scale-105 border-transparent bg-[#f3c2bc] text-[#0b1018] shadow-[0_0_calc(var(--u)*18)_#e38c8788]`;
  }
  if (focused) {
    return `${base} focused${primary ? " tv-primary" : ""} scale-105 border-transparent bg-white text-[#0b1018] shadow-[0_0_calc(var(--u)*18)_var(--tv-glow)]`;
  }
  if (primary) {
    return `${base} tv-primary border-accent/40 bg-accent-soft text-[#e2e8f0]`;
  }
  return `${base}${danger ? " danger" : ""} border-white/12 bg-white/7 text-[#e2e8f0]`;
};

export const TV_EMPTY =
  "tv-empty grid h-full place-content-center text-center text-muted [&_h2]:m-0 [&_h2]:mb-2 [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-strong [&_p]:m-0 [&_p]:text-[calc(var(--u)*15)]";

export const TV_ERROR =
  "tv-error m-0 text-sm text-[#f3c2bc]";

export const TV_DROPDOWN =
  "tv-dropdown absolute z-20 min-w-[calc(var(--u)*300)] rounded-xl border border-white/12 bg-[#121a26f2] p-2 shadow-[0_calc(var(--u)*18)_calc(var(--u)*40)_#0009] backdrop-blur-md [&_.tv-settings-list]:m-0 [&_.tv-settings-list]:max-h-[calc(var(--u)*380)] [&_.tv-settings-value_svg:only-of-type]:hidden";

export const TV_PROGRESS_BAR =
  "block h-full rounded-full bg-[linear-gradient(90deg,#0ea5e9,#7dd3fc)] transition-[width] duration-250 ease-linear";
