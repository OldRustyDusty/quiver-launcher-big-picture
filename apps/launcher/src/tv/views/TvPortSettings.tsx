/**
 * Controller-first Game settings drawer for TV mode, backed directly by
 * `usePortSettings` (port-settings.tsx / port_config.rs). Choices and sliders
 * step with Left/Right and write straight to the port's settings file; changes
 * made inside the game refresh when it closes.
 */
import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { PortSettingsState } from "../../port-settings";
import type { TvApp } from "../bridge";
import { TvDrawer, type DrawerRow } from "./TvDrawer";
import { TV_ERROR } from "./TvPrimitives";

const showingAdvanced = new Set<string>();

export function TvPortSettings({
  app,
  state,
  onClose,
}: {
  app: TvApp;
  state: PortSettingsState;
  onClose: () => void;
}) {
  const { view, problem, change } = state;
  const [advanced, setAdvanced] = useState(() => showingAdvanced.has(app.id));

  const hidden = view ? view.settings.filter((s) => s.advanced).length : 0;
  const shown = view ? view.settings.filter((s) => advanced || !s.advanced) : [];

  const toggleAdvanced = () => {
    if (advanced) showingAdvanced.delete(app.id);
    else showingAdvanced.add(app.id);
    setAdvanced(!advanced);
  };

  const rows: DrawerRow[] = shown.flatMap((s): DrawerRow[] => {
    const detail =
      [
        s.help,
        s.commandLine ? t`Used when you press Play.` : null,
        s.enabled ? null : s.needs ? t`Only used when ${s.needs[0]} is ${s.needs[1]}.` : t`Only used with another setting changed.`,
      ]
        .filter(Boolean)
        .join(" ") || undefined;

    if (s.choices) {
      const options = [
        ...(s.chosen === null
          ? [{ value: -1, label: s.other ? t`Something else (${s.other})` : t`Not set` }]
          : []),
        ...s.choices.map((label, i) => ({ value: i, label })),
      ];
      return [
        {
          kind: "choice",
          id: `ps:${s.id}`,
          group: s.group ?? undefined,
          label: s.label,
          detail,
          disabled: !s.enabled,
          options,
          value: s.chosen ?? -1,
          set: (v) => {
            const idx = Number(v);
            if (idx >= 0) void change(s.id, { choice: idx });
          },
        },
      ];
    }

    if (s.slider) {
      const slider = s.slider;
      const places = Math.min(4, (String(slider.step).split(".")[1] ?? "").length);
      const display =
        slider.value === null
          ? s.commandLine
            ? t`Game's own`
            : (slider.text ?? t`Not set`)
          : slider.text && Number(slider.text) === slider.value
            ? slider.text
            : slider.value.toFixed(places);
      return [
        {
          kind: "slider",
          id: `ps:${s.id}`,
          group: s.group ?? undefined,
          label: s.label,
          detail,
          disabled: !s.enabled,
          min: slider.min,
          max: slider.max,
          step: slider.step,
          value: slider.value,
          display,
          set: (v) => void change(s.id, { value: v }),
        },
      ];
    }

    return [];
  });

  if (hidden > 0) {
    rows.push({
      kind: "action",
      id: "toggle-advanced",
      divider: true,
      icon: <SlidersHorizontal aria-hidden="true" />,
      label: advanced ? t`Hide advanced options` : t`Show advanced options`,
      detail: advanced ? t`Show only the main game settings` : t`Show all ${hidden} advanced settings`,
      run: toggleAdvanced,
    });
  }

  const banner = (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-[calc(var(--u)*12.5)] leading-snug text-muted">
        <Trans>Changes go into the game's settings file straight away, and changes you make in the game show here once it closes.</Trans>
      </p>
      {view?.unreadable.map((path) => (
        <p key={path} className={TV_ERROR}>
          <Trans>Quiver couldn't read {path}, so the settings kept there aren't shown.</Trans>
        </p>
      ))}
      {problem && <p className={TV_ERROR}>{problem}</p>}
    </div>
  );

  return (
    <TvDrawer
      title={t`Game settings`}
      subtitle={app.title}
      banner={banner}
      rows={rows}
      onClose={onClose}
      wide
      className="tv-port-settings"
      emptyText={t`This game has no settings listed yet.`}
    />
  );
}
