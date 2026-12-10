export function scoreColor(score: number | null | undefined): string {
  if (score === null || score === undefined) return "#94a3b8";
  if (score >= 85) return "var(--accent-green)";
  if (score >= 65) return "#fbbf24";
  return "#f87171";
}

export function scoreTone(score: number | null | undefined): "good" | "warn" | "bad" | "muted" {
  if (score === null || score === undefined) return "muted";
  if (score >= 85) return "good";
  if (score >= 65) return "warn";
  return "bad";
}

export const toneClass: Record<string, string> = {
  good: "text-[var(--accent-green)]",
  warn: "text-[var(--accent-amber)]",
  bad: "text-[var(--accent-red)]",
  muted: "text-[var(--text-muted)]",
};

export function num(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function pct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const v = value > 1 ? value : value * 100;
  return `${v.toFixed(digits)}%`;
}

export function duration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return "0s";
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${rem}s`;
  return `${rem}s`;
}

export function degree(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${Math.round(value)}°`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function relativeDate(value: string | null | undefined, lang: "en" | "ar"): string {
  const d = parseDate(value);
  if (!d) return value ?? "—";
  const now = new Date();
  const day = 86_400_000;
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startDate = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((startToday - startDate) / day);
  if (diff === 0) return lang === "ar" ? "اليوم" : "today";
  if (diff === 1) return lang === "ar" ? "أمس" : "yesterday";
  if (diff > 1 && diff < 30) return lang === "ar" ? `منذ ${diff} أيام` : `${diff} days ago`;
  if (diff < 0) {
    const future = Math.abs(diff);
    return lang === "ar" ? `بعد ${future} أيام` : `in ${future} days`;
  }
  return d.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    month: "short",
    day: "numeric",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export function exactTime(value: string | null | undefined): string {
  const d = parseDate(value);
  return d ? d.toLocaleString() : value ?? "";
}

export function greeting(lang: "en" | "ar"): string {
  const h = new Date().getHours();
  if (lang === "ar") {
    if (h < 12) return "صباح الخير";
    if (h < 17) return "نهارك سعيد";
    return "مساء الخير";
  }
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export function isoDatesBack(days: number): string[] {
  const out: string[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  }
  return out;
}

export function hourRange(start: Date, end: Date): number[] {
  const out: number[] = [];
  const cur = new Date(start);
  while (cur <= end) {
    out.push(cur.getHours());
    cur.setHours(cur.getHours() + 1);
  }
  return out;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
