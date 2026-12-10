export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = String(err.detail);
      else if (err?.error) msg = String(err.error);
    } catch {
      // keep status message
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export function formatRelativeDate(isoLike: string, lang: "en" | "ar"): string {
  const parsed = new Date(isoLike.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return isoLike;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate(),
  );
  const diffDays = Math.round(
    (startOfToday.getTime() - startOfDate.getTime()) / (1000 * 60 * 60 * 24),
  );
  if (diffDays === 0) return lang === "ar" ? "اليوم" : "today";
  if (diffDays === 1) return lang === "ar" ? "أمس" : "yesterday";
  if (diffDays > 1 && diffDays < 30) {
    return lang === "ar" ? `منذ ${diffDays} أيام` : `${diffDays} days ago`;
  }
  return parsed.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    month: "short",
    day: "numeric",
    year: parsed.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

export function formatWeight(kg: number, units: "metric" | "imperial"): string {
  if (units === "imperial") {
    const lb = Math.round(kg * 2.20462 * 10) / 10;
    return `${lb} lb`;
  }
  return `${Math.round(kg * 10) / 10} kg`;
}
