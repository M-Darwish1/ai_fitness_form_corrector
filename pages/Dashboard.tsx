import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ChevronRight,
  Info,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import { useAuthStatus, useOverview } from "../api/hooks";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";
import { PageHeader, SectionCard, StatCard, Segmented, selectCls, EmptyState, ErrorPanel, SkeletonCard, Chip, ScoreRing } from "../components/ui";
import { WeeklyChart, TrendChart } from "../components/charts";
import { TrainingHeatmap } from "../components/Heatmap";
import { BodyMap } from "../components/BodyMap";
import { SessionsTable } from "../components/SessionsTable";
import { SessionDetailDrawer } from "../components/SessionDetailDrawer";
import { duration, greeting, num, pct, relativeDate, scoreColor } from "../lib/format";
import type { ExerciseAgg, Insight } from "../lib/types";

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

const insightIcon = (kind: string) => {
  if (kind === "warning") return AlertTriangle;
  if (kind === "positive") return TrendingUp;
  if (kind === "fault") return Activity;
  return Info;
};

export default function Dashboard() {
  const { lang, t, formatExercise } = usePreferences();
  const navigate = useNavigate();
  const { data: auth } = useAuthStatus();
  const [days, setDays] = useState<number | null>(null);
  const [exercise, setExercise] = useState("all");
  const [day, setDay] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const { demoMode, setDemoMode } = usePreferences();

  const { data, isLoading, error, refetch } = useOverview({
    days,
    exercise: exercise === "all" ? null : exercise,
    day,
    demo: demoMode,
  });

  const c = useCopy(
    {
      subtitle: "Every number here comes from workout_log.json, the classifier report, or a live computation.",
      greeting: greeting("en"),
      last: "Last session",
      open: "Open full session",
      ask: "Ask the coach about this set",
      noSession: "No session in this range",
      noSessionBody: "Start a set in the Live Coach and save it. It lands in workout_log.json and shows up here without a reload.",
      weekly: "Weekly volume",
      weeklySub: "Reps per week with sessions overlaid",
      heatmap: "Training days",
      heatmapSub: "Intensity by reps · last 16 weeks",
      recovery: "Muscle recovery",
      recoverySub: "Groups trained in the last 7 days",
      faults: "Fault analysis",
      faultsSub: "Live-rule events recorded in the log",
      thisMonth: "Most common this month",
      perExercise: "Per-exercise progress",
      perExerciseSub: "Trend, bests and the fault that shows up most",
      insights: "Data insights",
      insightsSub: "Deterministic checks over the selected range",
      sessions: "Sessions log",
      sessionsSub: "Sort, filter, open any set",
      clearDay: "Clear day",
      filterExercise: "Exercise",
      range: "Range",
      best: "Best avg score",
      longest: "Longest hold",
      top: "Top faults",
      drag: "No fault data in this range.",
    },
    {
      subtitle: "كل رقم هنا مصدره workout_log.json أو تقرير المصنّف أو حساب مباشر.",
      greeting: greeting("ar"),
      last: "آخر جلسة",
      open: "فتح الجلسة كاملة",
      ask: "اسأل المدرب عن هذه المجموعة",
      noSession: "لا توجد جلسة في هذا النطاق",
      noSessionBody: "ابدأ مجموعة من المدرب المباشر واحفظها. ستُضاف إلى workout_log.json وتظهر هنا دون إعادة تحميل.",
      weekly: "الحجم الأسبوعي",
      weeklySub: "التكرارات لكل أسبوع مع عدد الجلسات",
      heatmap: "أيام التدريب",
      heatmapSub: "الكثافة حسب التكرارات · آخر 16 أسبوعًا",
      recovery: "استشفاء العضلات",
      recoverySub: "المجموعات التي تدربت خلال آخر 7 أيام",
      faults: "تحليل الأخطاء",
      faultsSub: "أحداث القواعد المباشرة المسجلة في السجل",
      thisMonth: "الأكثر شيوعًا هذا الشهر",
      perExercise: "التقدم حسب التمرين",
      perExerciseSub: "الاتجاه والأرقام الأفضل وأكثر خطأ متكرر",
      insights: "ملاحظات من البيانات",
      insightsSub: "فحوصات حتمية على النطاق المحدد",
      sessions: "سجل الجلسات",
      sessionsSub: "رتّب وفلتر وافتح أي مجموعة",
      clearDay: "إزالة اليوم",
      filterExercise: "التمرين",
      range: "النطاق",
      best: "أفضل متوسط تقييم",
      longest: "أطول ثبات",
      drag: "لا بيانات أخطاء في هذا النطاق.",
    },
  );

  const last = data?.last_session ?? null;
  const lastLine = useMemo(() => {
    if (!last) return null;
    const parts = [
      formatExercise(last.exercise),
      relativeDate(last.date, lang),
      last.plank ? `${last.plank.total_hold_s}s hold` : `${last.count} reps`,
      last.avg_score !== null ? `${Math.round(last.avg_score)} avg` : null,
    ].filter(Boolean);
    return parts.join(" · ");
  }, [last, formatExercise, lang]);

  const askCoach = (prompt: string) => navigate("/chat", { state: { prompt } });

  const overallFaultMax = Math.max(1, ...(data?.fault_analysis.overall.map((f) => f.count) ?? [1]));

  return (
    <div className="pb-8">
      <PageHeader
        eyebrow={t.dashboard.title}
        title={`${c.greeting}${auth?.user?.name ? `, ${auth.user.name.split(" ")[0]}` : ""}`}
        subtitle={c.subtitle}
        actions={
          <>
            <button
              type="button"
              onClick={() => setDemoMode(!demoMode)}
              className={`glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 ${
                demoMode ? "border-[var(--accent-amber)] text-[var(--accent-amber)]" : ""
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
              {demoMode ? t.common.realMode : t.common.demoMode}
            </button>
            <Link to="/coach" className="px-3.5 py-1.5 rounded-xl text-sm font-semibold bg-[var(--accent-green)] text-[var(--bg-start)] hover:brightness-110 transition">
              {t.common.startSet}
            </Link>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Segmented
          label={c.range}
          value={days ?? 0}
          onChange={(v) => {
            setDays(v === 0 ? null : v);
            setDay(null);
          }}
          options={[
            { value: 7, label: t.dashboard.range7 },
            { value: 30, label: t.dashboard.range30 },
            { value: 90, label: t.dashboard.range90 },
            { value: 0, label: t.dashboard.rangeAll },
          ]}
        />
        <select
          aria-label={c.filterExercise}
          className={`${selectCls} !w-auto min-w-[150px]`}
          value={exercise}
          onChange={(e) => setExercise(e.target.value)}
        >
          <option value="all">{t.dashboard.allExercises}</option>
          {data?.available_exercises.map((ex) => (
            <option key={ex.key} value={ex.key}>
              {formatExercise(ex.key)}
            </option>
          ))}
        </select>
        {day && (
          <button type="button" onClick={() => setDay(null)} className="glass-btn px-2.5 py-2 text-xs inline-flex items-center gap-1.5">
            {day}
            <X className="w-3 h-3" />
            <span className="sr-only">{c.clearDay}</span>
          </button>
        )}
        {demoMode && <Chip tone="warn">{t.common.demoMode}</Chip>}
        {lastLine && (
          <span className="text-xs text-[var(--text-muted)] ms-auto hidden md:inline-flex items-center gap-1.5">
            <span className="text-[var(--text-dim)]">{c.last}:</span>
            {lastLine}
            <button
              type="button"
              onClick={() => last && setSessionId(last.id)}
              className="text-[var(--accent-blue)] hover:underline"
            >
              <ChevronRight className="w-3.5 h-3.5 rtl-flip" />
            </button>
          </span>
        )}
      </div>

      {error && <ErrorPanel message={(error as Error).message} onRetry={() => void refetch()} />}

      {isLoading && !data && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      )}

      {data && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-4 stagger">
            <StatCard label={t.dashboard.sessions} value={num(data.totals.sessions)} count={data.totals.sessions} delta={data.deltas.sessions} spark={data.sparklines.reps} hint={`${num(data.totals.active_days)} active days`} />
            <StatCard label={t.dashboard.totalReps} value={num(data.totals.reps)} count={data.totals.reps} delta={data.deltas.reps} spark={data.sparklines.reps} sparkColor="var(--accent-blue)" />
            <StatCard label={t.dashboard.activeDays} value={num(data.totals.active_days)} count={data.totals.active_days} delta={data.deltas.active_days} />
            <StatCard label={t.dashboard.currentStreak} value={`${num(data.totals.streak)}`} count={data.totals.streak} unit="days" hint={`${t.dashboard.longestStreak}: ${data.totals.longest_streak}`} />
            <StatCard label={t.dashboard.bestScore} value={data.totals.best_score !== null ? String(Math.round(data.totals.best_score)) : "—"} count={data.totals.best_score} unit="/100" spark={data.sparklines.score} sparkColor={scoreColor(data.totals.best_score)} />
            <StatCard
              label={t.dashboard.formTrend}
              value={data.totals.recent_avg_score !== null ? data.totals.recent_avg_score.toFixed(1) : "—"}
              count={data.totals.recent_avg_score}
              format={(n) => n.toFixed(1)}
              delta={data.totals.score_delta ?? undefined}
              hint={data.totals.score_delta !== null ? `${data.totals.score_delta > 0 ? "+" : ""}${data.totals.score_delta} pts vs prior 5` : "Not enough scored sets yet"}
            />
            <StatCard label={t.dashboard.totalVolume} value={num(data.totals.volume_kg, 1)} count={data.totals.volume_kg} format={(n) => num(n, 1)} unit="kg" delta={data.deltas.volume_kg} spark={data.sparklines.volume} sparkColor="var(--accent-teal)" />
            <StatCard label={t.dashboard.prsCount} value={num(data.totals.prs)} count={data.totals.prs} delta={data.deltas.prs} />
            <StatCard label={t.dashboard.avgSimilarity} value={data.totals.avg_similarity !== null ? data.totals.avg_similarity.toFixed(1) : "—"} count={data.totals.avg_similarity} format={(n) => n.toFixed(1)} unit="/100" delta={data.deltas.avg_similarity} spark={data.sparklines.similarity} sparkColor="var(--accent-green)" />
            <StatCard label={t.dashboard.avgHr} value={data.totals.avg_hr !== null ? String(data.totals.avg_hr) : "—"} count={data.totals.avg_hr} unit="bpm" delta={data.deltas.avg_hr} spark={data.sparklines.hr} sparkColor="var(--accent-red)" />
            <StatCard label={t.dashboard.plankTime} value={duration(data.totals.hold_s)} count={data.totals.hold_s} format={(n) => duration(n)} />
            <StatCard label={t.dashboard.trainingTime} value={duration(data.totals.duration_s)} count={data.totals.duration_s} format={(n) => duration(n)} delta={data.deltas.duration_s} />
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <SectionCard
              title={t.dashboard.spotlight}
              subtitle={last ? `${formatExercise(last.exercise)} · ${relativeDate(last.date, lang)}` : undefined}
              className="lg:col-span-2"
              actions={
                last ? (
                  <button type="button" onClick={() => setSessionId(last.id)} className="glass-btn px-2.5 py-1.5 text-xs">
                    {c.open}
                  </button>
                ) : null
              }
            >
              {!last ? (
                <EmptyState title={c.noSession} body={c.noSessionBody} action={<Link to="/coach" className="glass-btn px-3 py-1.5 text-xs">{t.common.startSet}</Link>} />
              ) : (
                <div className="grid md:grid-cols-[1fr_220px] gap-4">
                  <div>
                    <TrendChart
                      data={last.reps.map((r) => ({ label: String(r.n), value: r.score }))}
                      color="var(--accent-green)"
                      unit="/100"
                      height={200}
                      domain={[0, 100]}
                      description="Rep-by-rep form scores for the last session."
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {Object.keys(last.fault_counts).length ? (
                        Object.entries(last.fault_counts).map(([name, n]) => (
                          <Chip key={name} tone="warn">{name} × {n}</Chip>
                        ))
                      ) : (
                        <Chip tone="good">No faults recorded</Chip>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] px-3 py-2">
                      <div>
                        <div className="text-[10px] uppercase tracking-wide text-[var(--text-dim)]">Average</div>
                        <div className="font-mono-num text-lg">{last.avg_score ?? "—"}/100</div>
                      </div>
                      <ScoreRing score={last.avg_score} size={54} />
                    </div>
                    <dl className="text-xs space-y-1.5">
                      <Row label="Reps" value={last.plank ? `${last.plank.total_hold_s}s hold` : String(last.count)} />
                      <Row label="Best rep" value={last.best_score ? `${last.best_score}/100` : "—"} />
                      <Row label="Eccentric" value={last.avg_ecc_s ? `${last.avg_ecc_s}s` : "—"} />
                      <Row label="Concentric" value={last.avg_con_s ? `${last.avg_con_s}s` : "—"} />
                      <Row label="Velocity loss" value={last.velocity_loss_pct !== null ? pct(last.velocity_loss_pct / 100) : "—"} warn={(last.velocity_loss_pct ?? 0) > 20} />
                      <Row label="Similarity" value={last.avg_similarity !== null ? String(last.avg_similarity) : "—"} />
                      <Row label="HR" value={last.avg_hr ? `${last.avg_hr} bpm` : "—"} />
                    </dl>
                    <button
                      type="button"
                      onClick={() => askCoach(`Here is my last ${formatExercise(last.exercise)} set: ${last.count} reps, average score ${last.avg_score ?? "n/a"}, faults ${Object.entries(last.fault_counts).map(([k, v]) => `${k} x${v}`).join(", ") || "none"}. What should I fix next session?`)}
                      className="glass-btn mt-auto px-2.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {c.ask}
                    </button>
                  </div>
                </div>
              )}
            </SectionCard>

            <SectionCard title={c.insights} subtitle={c.insightsSub}>
              {data.insights.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">Nothing stands out in this range yet. Log a few more sets and the checks will have something to compare.</p>
              ) : (
                <ul className="space-y-2.5">
                  {data.insights.map((insight: Insight) => {
                    const Icon = insightIcon(insight.kind);
                    const tone =
                      insight.kind === "warning"
                        ? "text-[var(--accent-amber)]"
                        : insight.kind === "positive"
                          ? "text-[var(--accent-green)]"
                          : insight.kind === "fault"
                            ? "text-[var(--accent-red)]"
                            : "text-[var(--accent-blue)]";
                    return (
                      <li key={insight.id} className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] p-2.5">
                        <div className="flex items-start gap-2">
                          <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${tone}`} strokeWidth={1.75} />
                          <div className="min-w-0">
                            <div className="text-xs font-medium">{insight.title}</div>
                            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{insight.detail}</p>
                            <button
                              type="button"
                              onClick={() => askCoach(insight.prompt)}
                              className="text-[11px] text-[var(--accent-blue)] hover:underline mt-1 inline-flex items-center gap-1"
                            >
                              {t.common.askCoach}
                              <ArrowRight className="w-3 h-3 rtl-flip" />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SectionCard>
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <SectionCard title={c.weekly} subtitle={c.weeklySub} className="lg:col-span-2">
              <WeeklyChart data={data.weekly} />
            </SectionCard>
            <SectionCard title={c.heatmap} subtitle={c.heatmapSub}>
              <TrainingHeatmap dayReps={data.day_reps} selectedDay={day} onSelectDay={(d) => setDay(d)} />
            </SectionCard>
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <SectionCard title={c.recovery} subtitle={c.recoverySub}>
              <BodyMap recovery={data.recovery} />
            </SectionCard>
            <SectionCard
              title={c.faults}
              subtitle={c.faultsSub}
              className="lg:col-span-2"
              actions={
                data.fault_analysis.top_this_month ? (
                  <Chip tone="warn">
                    {c.thisMonth}: {data.fault_analysis.top_this_month.label} ({data.fault_analysis.top_this_month.count})
                  </Chip>
                ) : null
              }
            >
              {data.fault_analysis.overall.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">{c.drag}</p>
              ) : (
                <div className="grid md:grid-cols-2 gap-x-5 gap-y-2">
                  {data.fault_analysis.overall.slice(0, 10).map((fault) => (
                    <Link
                      key={fault.key}
                      to={`/learn?q=${encodeURIComponent(fault.label)}`}
                      className="group block"
                      title={`Open the fix for ${fault.label}`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="group-hover:text-[var(--accent-blue)]">{fault.label}</span>
                        <span className="font-mono-num text-[var(--text-muted)]">{fault.count}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--surface-control)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${(fault.count / overallFaultMax) * 100}%`,
                            background: "linear-gradient(90deg, var(--accent-amber), var(--accent-red))",
                          }}
                        />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              {data.fault_analysis.by_exercise && Object.keys(data.fault_analysis.by_exercise).length > 0 && (
                <details className="mt-3 text-xs">
                  <summary className="cursor-pointer text-[var(--text-muted)]">By exercise</summary>
                  <div className="grid sm:grid-cols-2 gap-2 mt-2">
                    {Object.entries(data.fault_analysis.by_exercise).map(([ex, rows]) => (
                      <div key={ex} className="rounded-lg border border-[var(--glass-border)] p-2">
                        <div className="font-medium mb-1">{formatExercise(ex)}</div>
                        <div className="text-[11px] text-[var(--text-muted)] space-y-0.5">
                          {rows.slice(0, 4).map((row) => (
                            <div key={row.key} className="flex justify-between gap-2">
                              <span>{row.label}</span>
                              <span className="font-mono-num">{row.count}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </SectionCard>
          </div>

          <SectionCard title={c.perExercise} subtitle={c.perExerciseSub} actions={<BarChart3 className="w-4 h-4 text-[var(--text-dim)]" strokeWidth={1.75} />}>
            {Object.keys(data.exercises).length === 0 ? (
              <EmptyState title="No exercise data in this range" />
            ) : (
              <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {Object.entries(data.exercises).map(([key, ex]) => (
                  <ExerciseCard key={key} exerciseKey={key} ex={ex} />
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard title={c.sessions} subtitle={c.sessionsSub}>
            <SessionsTable days={days} exercise={exercise} day={day} demo={demoMode} onOpen={setSessionId} />
          </SectionCard>
        </div>
      )}

      <SessionDetailDrawer sessionId={sessionId} onClose={() => setSessionId(null)} demo={demoMode} />
    </div>
  );
}

function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-[var(--text-muted)]">{label}</dt>
      <dd className={`font-mono-num ${warn ? "text-[var(--accent-amber)]" : ""}`}>{value}</dd>
    </div>
  );
}

function ExerciseCard({ exerciseKey, ex }: { exerciseKey: string; ex: ExerciseAgg }) {
  const { formatExercise } = usePreferences();
  const avg = mean(ex.scores.map((s) => s.value));
  const spark = ex.scores.map((s) => s.value);
  return (
    <Link to={`/exercises/${exerciseKey}`} className="lift glass-base rounded-2xl p-3 hover:border-[var(--glass-border-strong)] group">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold group-hover:text-[var(--accent-green)]">{formatExercise(exerciseKey)}</div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {ex.sessions} sessions · {ex.total_reps} reps
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-[var(--text-dim)] rtl-flip group-hover:text-[var(--text-primary)]" />
      </div>
      <div className="flex items-end justify-between mt-3">
        <div>
          <div className="text-[10px] uppercase tracking-wide text-[var(--text-dim)]">Avg form</div>
          <div className="font-mono-num text-xl" style={{ color: scoreColor(avg) }}>{avg !== null ? avg.toFixed(1) : "—"}</div>
        </div>
        <MiniSpark values={spark} />
      </div>
      <div className="flex flex-wrap gap-1 mt-2">
        {ex.faults_human.slice(0, 2).map((f) => (
          <Chip key={f.key} tone="warn">{f.label} × {f.count}</Chip>
        ))}
        {ex.prs.best_avg_score !== undefined && <Chip tone="good">Best {Math.round(ex.prs.best_avg_score)}</Chip>}
        {ex.prs.longest_hold_s !== undefined && <Chip tone="info">Hold {Math.round(ex.prs.longest_hold_s)}s</Chip>}
        {ex.prs.best_e1rm_kg !== undefined && <Chip tone="info">e1RM {ex.prs.best_e1rm_kg} kg</Chip>}
      </div>
    </Link>
  );
}

function MiniSpark({ values }: { values: number[] }) {
  if (values.length < 2) return <div className="h-6" />;
  const w = 90;
  const h = 26;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (w - 2) + 1;
    const y = h - 2 - ((v - min) / span) * (h - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg width={w} height={h} aria-hidden="true">
      <polyline points={pts.join(" ")} fill="none" stroke="var(--accent-green)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
