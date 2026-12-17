/**
 * Shared 4-column KPI summary strip and metric cards for Quiver Launcher and quiverlauncher.com.
 * Answers high-signal facts above the fold with clean flat panels and optional click navigation.
 */
import type { ReactNode } from "react";

export function KpiStrip({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <section className={`grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 ${className}`.trim()} aria-label={label}>
      {children}
    </section>
  );
}

export function KpiCard({
  label,
  icon,
  primary,
  subtitle,
  title,
  onClick,
  children,
}: {
  label: ReactNode;
  icon?: ReactNode;
  primary?: ReactNode;
  subtitle?: ReactNode;
  title?: string;
  onClick?: () => void;
  /** Optional custom content below the eyebrow (e.g. a Score + runs-bar). */
  children?: ReactNode;
}) {
  const base = "group flex flex-col justify-between gap-1.5 rounded-xl border border-line bg-panel px-4 py-3.5 text-left transition-colors";
  const interactive = onClick ? `${base} cursor-pointer hover:border-line-strong hover:bg-field/45` : base;

  const content = (
    <>
      <span className="flex items-center justify-between gap-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">
        <span>{label}</span>
        {icon}
      </span>
      {children ?? (
        <>
          <span className="truncate text-[16px] font-semibold tracking-tight text-strong tabular-nums" title={title}>
            {primary}
          </span>
          {subtitle && <span className="truncate text-xs text-muted">{subtitle}</span>}
        </>
      )}
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={interactive} onClick={onClick}>
        {content}
      </button>
    );
  }

  return <div className={base}>{content}</div>;
}
