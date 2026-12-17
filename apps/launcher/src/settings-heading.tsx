/**
 * A part of Settings' heading: its icon, its name, and under the name what's in it: a short line while the part is
 * folded, a fuller one while it's open, both above the line under the heading (app.css). The folding is
 * settings-page.tsx's useFolding.
 */
import type { ReactNode } from "react";

/**
 * A setting's text: its short name (three words or so), and under it, smaller and softer, a line saying more. For a
 * switch's or a dropdown's row, beside its control (app.css).
 */
export function OptionText({ name, description }: { name: ReactNode; description?: ReactNode }) {
  return (
    <span className="option-text grid min-w-0 flex-[1_1_180px] gap-0.5 py-1.5">
      <span className="option-name text-[14px] font-[550]">{name}</span>
      {description && (
        <span className="option-description break-words text-[12.5px] leading-[1.4] font-normal text-muted">
          {description}
        </span>
      )}
    </span>
  );
}

/** A group's title within a part: its icon, its name, and a line on to the part's edge, over the settings in it (app.css). */
export function SettingsGroup({ icon, title, extra }: { icon: ReactNode; title: ReactNode; extra?: ReactNode }) {
  return (
    <div className="settings-group-title flex min-w-0 items-center gap-2 text-[13px] font-semibold text-text-2 [[data-folded='true']:not([data-side-open])>&]:hidden [.settings-section>&]:mt-1.5 [.settings-section>&]:-mr-3 [.settings-section>&]:-ml-2.5 [.settings-section>&]:px-3 [.settings-section>h3+&]:mt-0 after:order-1 after:flex-1 after:rounded-[1px] after:border-t-2 after:border-line-strong after:opacity-55 after:content-[''] [&>:not(.layout-pick)]:opacity-55 [&>svg]:flex-none [&>svg]:text-muted">
      {icon}
      <span>{title}</span>
      {/* Past the line, at its end (app.css). */}
      {extra}
    </div>
  );
}

/** A thin line between groups of settings in one part (app.css). */
export const SettingsDivider = () => (
  <hr className="settings-divider my-1.5 -mr-3 ml-5 border-0 border-t border-line [.settings-section_.settings-section>&]:-ml-3" />
);

export function SettingsHeading({ icon, title, summary, details }: { icon: ReactNode; title: ReactNode; summary: string; details: string }) {
  return (
    <h3 className="m-0 flex items-start gap-2.5 text-[19px] font-semibold text-strong transition-[color,border-color] duration-180 [[data-folded='true']>&:not(:hover)]:text-text-2 [[data-no-fold]>&]:cursor-default [[data-no-fold]>&]:border-b-0 [[data-no-fold]>&]:pb-0 [[data-no-fold]>&]:text-[16px] [&>svg]:mt-[3px] [&>svg]:h-5 [&>svg]:w-5 [&>svg]:flex-none [&>svg]:text-current [[data-no-fold]>&>svg]:mt-0.5 [[data-no-fold]>&>svg]:h-[18px] [[data-no-fold]>&>svg]:w-[18px]">
      {icon}
      <span className="heading-text grid min-w-0 flex-1 gap-1 [[data-folded='true']>h3_&]:flex [[data-folded='true']>h3_&]:items-baseline [[data-folded='true']>h3_&]:gap-3">
        <span className="heading-title leading-[26px] [[data-folded='true']>h3_&]:flex-none">{title}</span>
        <span className="heading-summary ml-auto min-w-0 truncate text-right text-[13px] leading-[1.45] font-normal text-muted [.settings-section:not([data-folded='true'])>h3_&]:hidden [[data-no-fold]>h3_&]:hidden">
          {summary}
        </span>
        <span className="heading-details mb-1 text-left text-[13px] leading-[1.45] font-normal text-muted [text-wrap:pretty] [[data-folded='true']>h3_&]:hidden [[data-no-fold]>h3_&]:block">
          {details}
        </span>
      </span>
    </h3>
  );
}
