import { useMemo, useState } from "react";
import { useSessionDetail } from "../api/hooks";
import { Modal, ScoreRing, Chip, Tabs } from "./ui";
import { RepScoreChart, TrendChart } from "./charts";
import { degree, duration, num, pct, relativeDate } from "../lib/format";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";

export function SessionDetailDrawer({
  sessionId,
  onClose,
  demo = false,
}: {
  sessionId: number | null;
  onClose: () => void;
  demo?: boolean;
}) {
  const { lang, formatExercise } = usePreferences();
  const c = useCopy(
    {
      title: "Session detail",
      reps: "Reps",
      tempo: "Tempo",
      rom: "Range of motion",
      velocity: "Velocity",
      similarity: "Golden-rep similarity",
      faults: "Faults",
      rep: "rep",
      clean: "clean",
      noFaults: "No faults recorded in this set.",
    },
    {
      title: "تفاصيل الجلسة",
      reps: "التكرارات",
      tempo: "الإيقاع",
      rom: "مدى الحركة",
      velocity: "السرعة",
      similarity: "تطابق التكرار المرجعي",
      faults: "الأخطاء",
      rep: "تكرار",
      clean: "سليم",
      noFaults: "لا أخطاء مسجلة في هذه المجموعة.",
    },
  );
  const { data, isLoading, error } = useSessionDetail(sessionId, demo);
  const [tab, setTab] = useState<"reps" | "tempo" | "velocity" | "similarity">("reps");
  const [selectedRep, setSelectedRep] = useState<number | null>(null);

  const selected = useMemo(
    () => data?.reps.find((r) => r.n === selectedRep) ?? null,
    [data, selectedRep],
  );

  return (
    <Modal open={sessionId !== null} onClose={onClose} title={c.title} wide>
      {isLoading && <p className="text-sm text-[var(--text-muted)]">Loading session…</p>}
      {error && <p className="text-sm text-[var(--accent-red)]">{(error as Error).message}</p>}
      {data && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-lg font-semibold">{formatExercise(data.exercise)}</div>
              <div className="text-xs text-[var(--text-muted)]">
                {relativeDate(data.date, lang)} · {duration(data.duration_s)}
                {data.plank ? ` · hold ${data.plank.total_hold_s}s (best streak ${data.plank.best_streak_s}s)` : ""}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <div className="text-[11px] uppercase tracking-wide text-[var(--text-dim)]">Avg score</div>
                <div className="font-mono-num text-sm">{data.avg_score ?? "—"}/100</div>
              </div>
              <ScoreRing score={data.avg_score} size={62} />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <Metric label="Reps" value={String(data.count)} />
            <Metric label="Best rep" value={data.best_score ? `${data.best_score}/100` : "—"} />
            <Metric label="Eccentric" value={data.avg_ecc_s ? `${data.avg_ecc_s.toFixed(2)} s` : "—"} />
            <Metric label="Concentric" value={data.avg_con_s ? `${data.avg_con_s.toFixed(2)} s` : "—"} />
            <Metric label="Velocity loss" value={data.velocity_loss_pct !== null ? pct(data.velocity_loss_pct / 100) : "—"} warn={(data.velocity_loss_pct ?? 0) > 20} />
            <Metric label="Similarity" value={data.avg_similarity ? `${data.avg_similarity}` : "—"} />
            <Metric label="Volume" value={data.volume_kg ? `${num(data.volume_kg, 1)} kg` : "—"} />
            <Metric label="e1RM" value={data.e1rm_kg ? `${num(data.e1rm_kg, 1)} kg` : "—"} />
          </div>

          {data.prs.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {data.prs.map((pr) => (
                <Chip key={pr} tone="good">
                  PR · {pr}
                </Chip>
              ))}
            </div>
          )}

          <Tabs
            tabs={[
              { value: "reps", label: c.reps },
              { value: "tempo", label: c.tempo },
              { value: "velocity", label: c.velocity },
              { value: "similarity", label: c.similarity },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === "reps" && (
            <>
              <RepScoreChart reps={data.reps} onSelect={setSelectedRep} selected={selectedRep} />
              {selected && (
                <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">Rep {selected.n}</span>
                    <span className="font-mono-num">{selected.score ?? "—"}/100</span>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2 text-[var(--text-muted)]">
                    <span>Ecc {selected.eccentric_s ?? "—"} s</span>
                    <span>Con {selected.concentric_s ?? "—"} s</span>
                    <span>Min angle {degree(selected.min_angle)}</span>
                    <span>Similarity {selected.similarity ?? "—"}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {selected.faults.length ? (
                      selected.faults.map((f) => (
                        <Chip key={f} tone="warn">
                          {f}
                        </Chip>
                      ))
                    ) : (
                      <Chip tone="good">{c.clean}</Chip>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "tempo" && (
            <TrendChart
              data={data.reps.map((r) => ({ label: String(r.n), value: r.concentric_s }))}
              color="var(--accent-blue)"
              unit="s"
              description="Concentric time per rep in seconds."
            />
          )}

          {tab === "velocity" && (
            <div className="space-y-3">
              <TrendChart
                data={data.reps.map((r) => ({ label: String(r.n), value: r.velocity }))}
                color="var(--accent-amber)"
                unit="°/s"
                description="Concentric velocity per rep in degrees per second. The 20% drop marks fatigue."
              />
              {data.spec && (
                <TrendChart
                  data={data.reps.map((r) => ({ label: String(r.n), value: r.min_angle }))}
                  color="var(--accent-teal)"
                  unit="°"
                  description={`Range of motion per rep. Deep target for ${formatExercise(data.exercise)} is under ${data.spec.bottom_below} degrees.`}
                />
              )}
            </div>
          )}

          {tab === "similarity" && (
            <TrendChart
              data={data.reps.map((r) => ({ label: String(r.n), value: r.similarity }))}
              color="var(--accent-green)"
              unit="/100"
              description="DTW similarity to the recorded golden rep, per rep."
              domain={[0, 100]}
            />
          )}

          <div>
            <h3 className="text-xs font-semibold text-[var(--text-muted)] mb-2">{c.faults}</h3>
            {Object.keys(data.fault_counts).length ? (
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(data.fault_counts).map(([name, count]) => (
                  <Chip key={name} tone="warn">
                    {name} × {count}
                  </Chip>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">{c.noFaults}</p>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Metric({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-wide text-[var(--text-dim)]">{label}</div>
      <div className={`font-mono-num text-sm ${warn ? "text-[var(--accent-amber)]" : ""}`}>{value}</div>
    </div>
  );
}
