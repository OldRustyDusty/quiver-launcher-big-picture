/**
 * A controller binding drawn as the button looks: the four face buttons as circles with the one meant bigger and lit,
 * the D-pad as a cross with its arm lit, a stick as a circle with its way lit, shoulder buttons and triggers as their
 * frames with their name inside. Generic (Settings → Controller → Button prompts): the same with no controller's names,
 * so the face buttons by their place alone.
 */
import type { PadLabels } from "./native";
import { label } from "./spatial";

const FACE_AT = { North: [12, 4.5], East: [19.5, 12], South: [12, 19.5], West: [4.5, 12] } as const;
const WAY = /(Up|Down|Left|Right)$/;
const ARM: Record<string, string> = {
  Up: "M9 2h6v7H9z",
  Down: "M9 15h6v7H9z",
  Left: "M2 9h7v6H2z",
  Right: "M15 9h7v6h-7z",
};
const ARROW: Record<string, string> = {
  Up: "M12 3.5l3 3.5H9z",
  Down: "M12 20.5l3-3.5H9z",
  Left: "M3.5 12l3.5 3V9z",
  Right: "M20.5 12l-3.5 3V9z",
  // Both ways: a stick that scrolls up and down.
  Vertical: "M12 3.5l3 3.5H9zM12 20.5l3-3.5H9z",
};

/** Whether a binding is one of the four face buttons. */
export const isFace = (binding: string) => binding in FACE_AT;

const PAD_SHAPE = "pad-shape size-5 flex-none";
const PAD_LINE = "pad-line fill-none stroke-current [stroke-width:1.4] opacity-70";
const PAD_LIT = "pad-lit fill-accent";
const PAD_TEXT = "pad-text fill-current text-[9px] font-bold [dominant-baseline:central] [text-anchor:middle]";
const PAD_TEXT_ON = "pad-text pad-text-on fill-on-accent text-[9px] font-bold [dominant-baseline:central] [text-anchor:middle]";
const PAD_FRAME_BASE = "inline-flex min-w-[26px] items-center justify-center border-[1.4px] border-current px-[5px] text-[10px] leading-none font-bold";

function Face({ binding }: { binding: keyof typeof FACE_AT }) {
  return (
    <svg className={PAD_SHAPE} viewBox="0 0 24 24" aria-hidden="true">
      {(Object.keys(FACE_AT) as (keyof typeof FACE_AT)[]).map((b) => {
        const [x, y] = FACE_AT[b];
        return b === binding ? <circle key={b} cx={x} cy={y} r={4.3} className={PAD_LIT} /> : <circle key={b} cx={x} cy={y} r={3.1} className={PAD_LINE} />;
      })}
    </svg>
  );
}

function DPad({ way }: { way: string }) {
  return (
    <svg className={PAD_SHAPE} viewBox="0 0 24 24" aria-hidden="true">
      <path className={PAD_LINE} d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" />
      <path className={PAD_LIT} d={ARM[way]} />
    </svg>
  );
}

function Stick({ side, way }: { side: string; way?: string }) {
  return (
    <svg className={PAD_SHAPE} viewBox="0 0 24 24" aria-hidden="true">
      <circle className={way ? PAD_LINE : PAD_LIT} cx={12} cy={12} r={9.5} />
      {way && <path className={PAD_LIT} d={ARROW[way]} />}
      <text x={12} y={12} className={way ? PAD_TEXT : PAD_TEXT_ON}>
        {side}
      </text>
    </svg>
  );
}

/**
 * One binding, drawn; its name kept for screen readers. `binding` may also be "LeftStick" or "RightStick" alone, a
 * stick that scrolls both ways.
 */
export function PadGlyph({ binding, labels, generic }: { binding: string; labels: PadLabels | null; generic?: boolean }) {
  const name = /^(Left|Right)Stick$/.test(binding) ? (binding.startsWith("Left") ? "LS" : "RS") : label("pad", binding, labels);
  const side = binding.startsWith("Left") ? "L" : "R";
  const way = WAY.exec(binding)?.[1];
  let shape;
  if (binding in FACE_AT)
    shape = (
      <>
        <Face binding={binding as keyof typeof FACE_AT} />
        {!generic && <span className="pad-name font-semibold">{name}</span>}
      </>
    );
  else if (binding.startsWith("DPad") && way) shape = <DPad way={way} />;
  else if (/^(Left|Right)Stick$/.test(binding)) shape = <Stick side={side} way="Vertical" />;
  else if (/^(Left|Right)Stick/.test(binding) && way) shape = <Stick side={side} way={way} />;
  else if (/^(Left|Right)Thumb$/.test(binding)) shape = <Stick side={generic ? side : name} />;
  else if (/^(Left|Right)Trigger2$/.test(binding)) shape = <span className={`pad-frame pad-trigger ${PAD_FRAME_BASE} h-5 rounded-t-[10px] rounded-b-[4px]`}>{generic ? side : name}</span>;
  else if (/^(Left|Right)Trigger$/.test(binding)) shape = <span className={`pad-frame pad-shoulder ${PAD_FRAME_BASE} h-4 rounded-t-lg rounded-b-[4px]`}>{generic ? side : name}</span>;
  else shape = <span className={`pad-frame ${PAD_FRAME_BASE} h-4 rounded-[5px]`}>{name}</span>;
  return (
    <span className="pad-bind inline-flex items-center gap-[3px]" role="img" aria-label={name} title={name}>
      {shape}
    </span>
  );
}
