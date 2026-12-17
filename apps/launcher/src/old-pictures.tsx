/**
 * Where the pictures the player chose for their apps in Quiver Launcher 3 go (old-library.tsx). 3.x had one picture
 * for each app; Quiver Launcher 4 has several kinds, each shown in its own places, so the player says which kinds
 * theirs were more like, any number of them. Each choice shows one of their own pictures in its shape, cropped as a card
 * crops it, with where it shows and its size.
 */
import { useEffect, useState } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { isArtAddress, slotWords, type ArtSlot } from "./custom-art";
import { native, type V3Library } from "./native";

/** The kinds of picture a 3.x picture can become, in the order offered. */
export const OLD_PICTURE_SLOTS: readonly ArtSlot[] = ["icon", "cover", "box"];
/** As before there was a choice: 3.x's pictures were its library's icons. */
export const DEFAULT_OLD_PICTURE_SLOTS: readonly ArtSlot[] = ["icon"];

/** Whether a library has pictures to bring: any app with one. */
export const hasOldPictures = (library: V3Library) => library.apps.some((a) => a.icon && (a.repository || a.catalogId));

/** One of the library's pictures to show in each shape: the first that loads, from an address or a file. */
function useSample(library: V3Library) {
  const pictures = library.apps.flatMap((a) => (a.icon && (a.repository || a.catalogId) ? [a.icon] : []));
  const key = pictures.slice(0, 5).join("\n");
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let gone = false;
    let made: string | undefined;
    (async () => {
      for (const picture of key.split("\n").filter(Boolean)) {
        if (isArtAddress(picture)) return !gone && setSrc(picture);
        const bytes = await native.readBackground(picture).catch(() => null);
        if (bytes && !gone) {
          made = URL.createObjectURL(new Blob([bytes]));
          return setSrc(made);
        }
      }
    })();
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [key]);
  return src;
}

/**
 * The choice, as a box for each kind with a preview. `compact`, for the library's banner: the boxes alone, each with its
 * shape and size in a line, as there's no room for previews there.
 */
export function OldPictures({ library, value, onChange, compact }: { library: V3Library; value: readonly ArtSlot[]; onChange: (slots: ArtSlot[]) => void; compact?: boolean }) {
  const sample = useSample(library);
  const [failed, setFailed] = useState<string>();
  const toggle = (slot: ArtSlot, on: boolean) => onChange(OLD_PICTURE_SLOTS.filter((s) => (s === slot ? on : value.includes(s))));
  return (
    <fieldset className={`old-pictures${compact ? " compact" : ""} m-0 grid min-w-0 gap-2 border-0 p-0 in-[.banner]:order-1 in-[.banner]:flex-[1_1_100%]`}>
      <legend className="mb-1 p-0 font-semibold text-strong">
        <Trans>Your custom images from Quiver Launcher 3</Trans>
      </legend>
      <p className="muted m-0 text-[13px] text-muted">
        <Trans>Quiver Launcher 3 had one image for each app. Quiver Launcher 4 has a few kinds, each shown in different places. Were yours more like icons, covers or box art? Choose what card displays your custom images should be added to.</Trans>
      </p>
      <div className="old-pictures-choices grid grid-cols-1 gap-2.5 min-[561px]:grid-cols-3">
        {OLD_PICTURE_SLOTS.map((slot) => {
          const { label, hint, shape } = slotWords(slot);
          const on = value.includes(slot);
          return (
            <label
              key={slot}
              className={`old-picture relative grid cursor-pointer gap-2 rounded-lg border border-line-strong bg-field transition-colors hover:border-accent data-[on]:border-accent data-[on]:bg-accent-soft data-[on]:shadow-[inset_0_0_0_1px_var(--accent)] ${compact ? "grid-rows-[auto] py-2 pr-2.5 pl-[34px]" : "grid-rows-[auto_1fr] p-2.5"}`}
              data-slot={slot}
              data-on={on || undefined}
            >
              <input
                className={`absolute left-2.5 z-[1] m-0 ${compact ? "top-[11px]" : "top-2.5"}`}
                type="checkbox"
                checked={on}
                onChange={(e) => toggle(slot, e.target.checked)}
              />
              {!compact && (
                <span className="old-picture-frame flex h-[110px] items-center justify-center" aria-hidden="true">
                  <span
                    className={`old-picture-shape block max-w-full overflow-hidden rounded-lg border border-line-strong bg-panel ${slot === "cover" ? "h-auto w-full" : "h-full"}`}
                    style={{ aspectRatio: shape }}
                  >
                    {sample && failed !== sample && (
                      <img className="block h-full w-full object-cover" src={sample} alt="" onError={() => setFailed(sample)} />
                    )}
                  </span>
                </span>
              )}
              <span className="old-picture-words grid min-w-0 gap-0.5">
                <strong className="text-[14px] font-semibold text-strong">{label}</strong>
                <small className="text-[12px] leading-[1.35] text-muted">{hint}</small>
              </span>
            </label>
          );
        })}
      </div>
      {value.length === 0 && (
        <p className="muted small m-0 text-[12px] text-muted">
          {t`Your custom images won't come over. You can still give any app pictures later, from Change name or artwork on its page.`}
        </p>
      )}
    </fieldset>
  );
}
