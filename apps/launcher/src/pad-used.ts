/**
 * Whether a controller has been pressed since one connected: Settings → Navigation's "Controller activates Simple
 * mode" set to Input goes into Simple only then (library-view.tsx). Set by a press (spatial.ts), let go once no
 * controller is connected.
 */
let used = false;
const listeners = new Set<() => void>();

export const padUsed = () => used;
export const watchPadUsed = (on: () => void) => (listeners.add(on), () => void listeners.delete(on));
export function setPadUsed(on: boolean) {
  if (on === used) return;
  used = on;
  for (const l of listeners) l();
}
