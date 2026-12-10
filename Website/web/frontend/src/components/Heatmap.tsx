import { useMemo } from "react";
import { useCopy } from "../lib/useCopy";
import { isoDatesBack } from "../lib/format";

function mondayStartWeeksBack(weeks: number): Date {
  const today = new Date();
  const dow = (today.getDay() + 6) % 7; // Monday = 0
  const monday = new Date(today);
  monday.setDate(today.getDate() - dow - (weeks - 1) * 7);
  monday.setHours(0, 0, 0, 0);
  return monday;
}

export function TrainingHeatmap({
  dayReps,
  onSelectDay,
  selectedDay,
}: {
  dayReps: Record<string, number>;
  onSelectDay: (day: string | null) => void;
  selectedDay: string | null;
}) {
  const c = useCopy(
    { title: "Last 16 weeks", less: "Less", more: "More", none: "No training", click: "Click a day to filter the dashboard" },
    { title: "آخر 16 أسبوعًا", less: "أقل", more: "أكثر", none: "لا تدريب", click: "اضغط على يوم لتصفية اللوحة" },
  );
  const weeks = 16;
  const max = Math.max(1, ...Object.values(dayReps));
  const start = useMemo(() => mondayStartWeeksBack(weeks), [weeks]);
  const days = useMemo(() => {
    const out: Array<{ iso: string; date: Date; reps: number }> = [];
    const d = new Date(start);
    for (let i = 0; i < weeks * 7; i++) {
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      out.push({ iso, date: new Date(d), reps: dayReps[iso] ?? 0 });
      d.setDate(d.getDate() + 1);
    }
    return out;
  }, [dayReps, start]);
  const todayIso = isoDatesBack(1)[0];
  const monthLabels = useMemo(() => {
    const labels: Array<{ col: number; label: string }> = [];
    let lastMonth = -1;
    for (let w = 0; w < weeks; w++) {
      const d = days[w * 7];
      if (d && d.date.getMonth() !== lastMonth) {
        lastMonth = d.date.getMonth();
        labels.push({ col: w, label: d.date.toLocaleDateString("en-US", { month: "short" }) });
      }
    }
    return labels;
  }, [days, weeks]);

  return (
    <div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <div className="flex flex-col gap-1 pt-[18px] text-[9px] text-[var(--text-dim)]">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <span key={d} className="h-[13px] leading-[13px]">
              {d}
            </span>
          ))}
        </div>
        <div>
          <div className="relative h-[16px]" style={{ width: weeks * 15 }}>
            {monthLabels.map((m) => (
              <span key={`${m.col}-${m.label}`} className="absolute text-[9px] text-[var(--text-dim)]" style={{ insetInlineStart: m.col * 15 }}>
                {m.label}
              </span>
            ))}
          </div>
          <div className="grid grid-flow-col grid-rows-7 gap-[2px]" style={{ gridAutoColumns: 13 }}>
            {days.map((d) => {
              const level = d.reps === 0 ? 0 : Math.min(4, Math.ceil((d.reps / max) * 4));
              const isFuture = d.iso > todayIso;
              const selected = selectedDay === d.iso;
              return (
                <button
                  key={d.iso}
                  type="button"
                  disabled={isFuture}
                  onClick={() => onSelectDay(selected ? null : d.iso)}
                  title={`${d.iso} · ${d.reps ? `${d.reps} reps` : c.none}`}
                  aria-label={`${d.iso}: ${d.reps ? `${d.reps} reps` : c.none}`}
                  className={`h-[13px] w-[13px] rounded-[3px] border transition-transform hover:scale-110 ${
                    selected ? "border-[var(--accent-blue)] ring-1 ring-[var(--accent-blue)]" : "border-transparent"
                  }`}
                  style={{
                    background:
                      level === 0
                        ? "var(--surface-control)"
                        : `rgba(var(--heatmap-rgb), ${0.14 + level * 0.2})`,
                    opacity: isFuture ? 0.25 : 1,
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between mt-2 text-[10px] text-[var(--text-dim)]">
        <span>{c.click}</span>
        <span className="flex items-center gap-1">
          {c.less}
          {[0, 1, 2, 3, 4].map((l) => (
            <span
              key={l}
              className="w-[10px] h-[10px] rounded-[2px] inline-block"
              style={{ background: l === 0 ? "var(--surface-control)" : `rgba(var(--heatmap-rgb), ${0.14 + l * 0.2})` }}
            />
          ))}
          {c.more}
        </span>
      </div>
    </div>
  );
}
