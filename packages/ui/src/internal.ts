/** Small helpers shared by the components. No DOM access at module load (SSR-safe). */

/** Joins class names, skipping empty values; `undefined` when nothing is left (no `class=""`). */
export function cx(...names: ReadonlyArray<string | false | null | undefined>): string | undefined {
  const joined = names.filter((n): n is string => typeof n === "string" && n.length > 0).join(" ");
  return joined.length > 0 ? joined : undefined;
}

const pad = (n: number): string => String(n).padStart(2, "0");

function parts(date: Date, timeZone: string): Record<string, number> {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  });
  const out: Record<string, number> = {};
  for (const p of fmt.formatToParts(date)) if (p.type !== "literal") out[p.type] = Number(p.value);
  return out;
}

/** Tick time format `YYYY-MM-DD HH:mm` in the user's time zone (COMPONENTS §12 data rule). */
export function formatTick(date: Date, timeZone: string): string {
  const p = parts(date, timeZone);
  return `${p.year}-${pad(p.month ?? 0)}-${pad(p.day ?? 0)} ${pad(p.hour ?? 0)}:${pad(p.minute ?? 0)}`;
}

/** Spoken form for accessible names, e.g. `12월 12일 09:12`. */
export function formatSpoken(date: Date, timeZone: string): string {
  const p = parts(date, timeZone);
  return `${p.month}월 ${p.day}일 ${pad(p.hour ?? 0)}:${pad(p.minute ?? 0)}`;
}

/** Rejects script URLs in links (defence in depth on top of React's own check). */
export function safeHref(href: string): string {
  if (/^\s*(javascript|data|vbscript):/i.test(href)) throw new RangeError("unsafe href scheme");
  return href;
}
