import type { ReactNode } from "react";
import type { RecoveryRow } from "../lib/types";
import { useCopy } from "../lib/useCopy";

const STATUS_COLOR: Record<string, string> = {
  recovering: "#fbbf24",
  ready: "var(--accent-green)",
  detraining: "#60a5fa",
};

function find(rows: RecoveryRow[], muscle: string): RecoveryRow | undefined {
  return rows.find((r) => r.muscle === muscle);
}

function Region({
  rows,
  muscle,
  children,
  label,
}: {
  rows: RecoveryRow[];
  muscle: string;
  children: ReactNode;
  label: string;
}) {
  const row = find(rows, muscle);
  const status = row?.status ?? "detraining";
  const color = row ? STATUS_COLOR[status] : "rgba(148, 163, 184, 0.18)";
  return (
    <g>
      <title>{`${label}: ${row ? `${status}, ${row.sessions_7d} sets in 7 d` : "no recent data"}`}</title>
      <g fill={color} fillOpacity={row ? 0.72 : 0.16} stroke="rgba(255,255,255,0.18)" strokeWidth="0.6">
        {children}
      </g>
    </g>
  );
}

export function BodyMap({ recovery }: { recovery: RecoveryRow[] }) {
  const c = useCopy(
    {
      title: "Front & back",
      legend: [
        { status: "recovering", label: "Recovering (<2 d)" },
        { status: "ready", label: "Ready (≤7 d)" },
        { status: "detraining", label: "Detraining (>7 d)" },
      ],
      muscle: "Muscle group",
      sets: "Sets · 7 d",
      days: "Last trained",
      none: "no data",
    },
    {
      title: "أمام وخلف",
      legend: [
        { status: "recovering", label: "في الاستشفاء (<يومين)" },
        { status: "ready", label: "جاهزة (≤7 أيام)" },
        { status: "detraining", label: "تحتاج تحفيزًا (>7 أيام)" },
      ],
      muscle: "مجموعة العضلات",
      sets: "مجموعات · 7 أيام",
      days: "آخر تدريب",
      none: "لا بيانات",
    },
  );

  const base = "rgba(148, 163, 184, 0.14)";
  const outline = "rgba(255,255,255,0.2)";

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-2 text-[11px] text-[var(--text-muted)]">
        {c.legend.map((l) => (
          <span key={l.status} className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: STATUS_COLOR[l.status] }} />
            {l.label}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 max-w-[300px] mx-auto">
        <svg viewBox="0 0 100 220" role="img" aria-label="Front body map" className="w-full">
          <circle cx="50" cy="20" r="10" fill={base} stroke={outline} strokeWidth="0.7" />
          <rect x="45" y="29" width="10" height="7" fill={base} stroke={outline} strokeWidth="0.6" />
          <Region rows={recovery} muscle="neck" label="neck">
            <rect x="45" y="30" width="10" height="6" rx="2" />
          </Region>
          <Region rows={recovery} muscle="shoulders" label="shoulders">
            <ellipse cx="28" cy="43" rx="9" ry="6" />
            <ellipse cx="72" cy="43" rx="9" ry="6" />
          </Region>
          <Region rows={recovery} muscle="chest" label="chest">
            <path d="M32 42 h36 l-3 20 h-30 z" />
          </Region>
          <Region rows={recovery} muscle="core" label="core">
            <path d="M35 63 h30 l-2 26 h-26 z" />
          </Region>
          <Region rows={recovery} muscle="biceps" label="biceps">
            <rect x="18" y="47" width="9" height="26" rx="4" />
            <rect x="73" y="47" width="9" height="26" rx="4" />
          </Region>
          <Region rows={recovery} muscle="forearms" label="forearms">
            <rect x="16" y="74" width="8" height="26" rx="4" />
            <rect x="76" y="74" width="8" height="26" rx="4" />
          </Region>
          <Region rows={recovery} muscle="hips" label="hips">
            <path d="M33 89 h34 l3 14 h-40 z" opacity="0.9" />
          </Region>
          <Region rows={recovery} muscle="quads" label="quads">
            <rect x="36" y="104" width="12" height="48" rx="5" />
            <rect x="52" y="104" width="12" height="48" rx="5" />
          </Region>
          <Region rows={recovery} muscle="calves" label="calves">
            <rect x="37" y="154" width="10" height="40" rx="4" />
            <rect x="53" y="154" width="10" height="40" rx="4" />
          </Region>
        </svg>
        <svg viewBox="0 0 100 220" role="img" aria-label="Back body map" className="w-full">
          <circle cx="50" cy="20" r="10" fill={base} stroke={outline} strokeWidth="0.7" />
          <rect x="45" y="29" width="10" height="7" fill={base} stroke={outline} strokeWidth="0.6" />
          <Region rows={recovery} muscle="neck" label="neck">
            <rect x="45" y="30" width="10" height="6" rx="2" />
          </Region>
          <Region rows={recovery} muscle="shoulders" label="delts">
            <ellipse cx="28" cy="43" rx="9" ry="6" />
            <ellipse cx="72" cy="43" rx="9" ry="6" />
          </Region>
          <Region rows={recovery} muscle="back" label="back">
            <path d="M32 42 h36 l-2 24 h-32 z" />
          </Region>
          <Region rows={recovery} muscle="lower back" label="lower back">
            <path d="M36 66 h28 l-1 14 h-26 z" />
          </Region>
          <Region rows={recovery} muscle="triceps" label="triceps">
            <rect x="18" y="47" width="9" height="26" rx="4" />
            <rect x="73" y="47" width="9" height="26" rx="4" />
          </Region>
          <Region rows={recovery} muscle="forearms" label="forearms">
            <rect x="16" y="74" width="8" height="26" rx="4" />
            <rect x="76" y="74" width="8" height="26" rx="4" />
          </Region>
          <Region rows={recovery} muscle="glutes" label="glutes">
            <path d="M33 88 h34 l3 18 h-40 z" />
          </Region>
          <Region rows={recovery} muscle="hamstrings" label="hamstrings">
            <rect x="36" y="108" width="12" height="44" rx="5" />
            <rect x="52" y="108" width="12" height="44" rx="5" />
          </Region>
          <Region rows={recovery} muscle="calves" label="calves">
            <rect x="37" y="154" width="10" height="40" rx="4" />
            <rect x="53" y="154" width="10" height="40" rx="4" />
          </Region>
        </svg>
      </div>
      <div className="mt-3 max-h-[150px] overflow-auto">
        <table className="w-full text-[11px] text-left">
          <thead className="text-[var(--text-dim)] sticky top-0 bg-[var(--glass-base-bg)]">
            <tr>
              <th className="py-1 font-medium">{c.muscle}</th>
              <th className="py-1 font-medium text-right">{c.sets}</th>
              <th className="py-1 font-medium text-right">{c.days}</th>
            </tr>
          </thead>
          <tbody>
            {recovery.map((r) => (
              <tr key={r.muscle} className="border-t border-[var(--glass-border)]">
                <td className="py-1 capitalize flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: STATUS_COLOR[r.status] }} />
                  {r.muscle}
                </td>
                <td className="py-1 text-right font-mono-num">{r.sessions_7d}</td>
                <td className="py-1 text-right text-[var(--text-muted)]">
                  {r.days_since === null ? c.none : r.days_since === 0 ? "today" : `${r.days_since} d`}
                </td>
              </tr>
            ))}
            {!recovery.length && (
              <tr>
                <td colSpan={3} className="py-2 text-[var(--text-muted)]">
                  No muscle data yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
