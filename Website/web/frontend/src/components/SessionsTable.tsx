import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download } from "lucide-react";
import { useSessions } from "../api/hooks";
import { ScoreBadge } from "./GlassPrimitives";
import { EmptyState, ErrorPanel, Chip } from "./ui";
import { duration, exactTime, pct, relativeDate } from "../lib/format";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";

const SORTS = [
  { key: "date", label: "Date" },
  { key: "exercise_label", label: "Exercise" },
  { key: "reps", label: "Reps" },
  { key: "score", label: "Score" },
  { key: "hold_s", label: "Hold" },
  { key: "tempo_s", label: "Tempo" },
  { key: "similarity", label: "Similarity" },
  { key: "velocity_loss_pct", label: "Velocity loss" },
  { key: "avg_hr", label: "HR" },
] as const;

export function SessionsTable({
  days,
  exercise,
  day,
  demo,
  onOpen,
}: {
  days: number | null;
  exercise: string;
  day: string | null;
  demo: boolean;
  onOpen: (id: number) => void;
}) {
  const { lang, formatExercise } = usePreferences();
  const c = useCopy(
    {
      empty: "Nothing logged yet. Do one set and it'll show up here.",
      emptyBody: "Finished sets saved from the Live Coach land in workout_log.json and appear here right away.",
      page: "Page",
      of: "of",
      prev: "Previous page",
      next: "Next page",
      export: "Export CSV",
      total: "sessions",
      hold: "Hold",
      fault: "Top fault",
      noFault: "clean",
    },
    {
      empty: "لا توجد جلسات مسجلة بعد. أنجز مجموعة واحدة وستظهر هنا.",
      emptyBody: "المجموعات التي تُحفظ من المدرب المباشر تُضاف إلى workout_log.json وتظهر هنا فورًا.",
      page: "صفحة",
      of: "من",
      prev: "الصفحة السابقة",
      next: "الصفحة التالية",
      export: "تصدير CSV",
      total: "جلسة",
      hold: "ثبات",
      fault: "أبرز خطأ",
      noFault: "سليم",
    },
  );
  const [sort, setSort] = useState<string>("date");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [days, exercise, day, demo]);

  const { data, isLoading, error, refetch } = useSessions({
    days,
    exercise: exercise === "all" ? null : exercise,
    day,
    demo,
    sort,
    order,
    page,
    pageSize: 10,
  });

  const toggleSort = (key: string) => {
    if (sort === key) {
      setOrder(order === "desc" ? "asc" : "desc");
    } else {
      setSort(key);
      setOrder("desc");
    }
    setPage(1);
  };

  const sortArrow = (key: string) => {
    if (sort !== key) return null;
    return order === "desc" ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />;
  };

  if (error) return <ErrorPanel message={(error as Error).message} onRetry={() => void refetch()} />;
  if (isLoading && !data) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-9 rounded-lg bg-white/5 animate-pulse" />
        ))}
      </div>
    );
  }
  if (!data || data.total === 0) {
    return <EmptyState title={c.empty} body={c.emptyBody} />;
  }

  const pages = Math.max(1, Math.ceil(data.total / data.page_size));

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-xs text-[var(--text-muted)] font-mono-num">
          {data.total.toLocaleString("en-US")} {c.total}
        </span>
        <a href={`/api/export.csv`} className="glass-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1.5">
          <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
          {c.export}
        </a>
      </div>
      <div className="overflow-x-auto -mx-1">
        <table className="w-full text-xs min-w-[760px]">
          <thead>
            <tr className="text-[var(--text-dim)]">
              {SORTS.map((s) => (
                <th
                  key={s.key}
                  scope="col"
                  aria-sort={sort === s.key ? (order === "asc" ? "ascending" : "descending") : "none"}
                  className="text-start font-medium py-2 px-1.5"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(s.key)}
                    className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                  >
                    {s.label}
                    {sortArrow(s.key)}
                  </button>
                </th>
              ))}
              <th scope="col" className="text-start font-medium py-2 px-1.5">
                {c.fault}
              </th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((row) => (
              <tr
                key={row.id}
                className="border-t border-[var(--glass-border)] hover:bg-white/5 cursor-pointer"
                onClick={() => onOpen(row.id)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpen(row.id);
                  }
                }}
              >
                <td className="py-2 px-1.5 whitespace-nowrap" title={exactTime(row.date)}>
                  {relativeDate(row.date, lang)}
                </td>
                <td className="py-2 px-1.5">{formatExercise(row.exercise)}</td>
                <td className="py-2 px-1.5 font-mono-num">{row.reps || "—"}</td>
                <td className="py-2 px-1.5">
                  <ScoreBadge score={row.score} />
                </td>
                <td className="py-2 px-1.5 font-mono-num">{row.hold_s ? duration(row.hold_s) : "—"}</td>
                <td className="py-2 px-1.5 font-mono-num">{row.tempo_s ? `${row.tempo_s}s` : "—"}</td>
                <td className="py-2 px-1.5 font-mono-num">{row.similarity ?? "—"}</td>
                <td className={`py-2 px-1.5 font-mono-num ${(row.velocity_loss_pct ?? 0) > 20 ? "text-[var(--accent-amber)]" : ""}`}>
                  {row.velocity_loss_pct !== null && row.velocity_loss_pct !== undefined ? pct(row.velocity_loss_pct / 100) : "—"}
                </td>
                <td className="py-2 px-1.5 font-mono-num">{row.avg_hr ?? "—"}</td>
                <td className="py-2 px-1.5">
                  {row.top_fault ? <Chip tone="warn">{row.top_fault_label}</Chip> : <Chip tone="good">{c.noFault}</Chip>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between mt-3 text-xs">
        <span className="text-[var(--text-muted)] font-mono-num">
          {c.page} {data.page} {c.of} {pages}
        </span>
        <div className="flex gap-1">
          <button
            type="button"
            aria-label={c.prev}
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="glass-btn p-1.5 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4 rtl-flip" />
          </button>
          <button
            type="button"
            aria-label={c.next}
            disabled={page >= pages}
            onClick={() => setPage((p) => Math.min(pages, p + 1))}
            className="glass-btn p-1.5 disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4 rtl-flip" />
          </button>
        </div>
      </div>
    </div>
  );
}
