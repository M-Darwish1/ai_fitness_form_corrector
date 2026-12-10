import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Camera } from "lucide-react";
import { useOverview } from "../api/hooks";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";
import { PageHeader, SectionCard, StatCard, ErrorPanel, EmptyState, Chip, SkeletonCard } from "../components/ui";
import { TrendChart, BarsChart } from "../components/charts";
import { SessionsTable } from "../components/SessionsTable";
import { SessionDetailDrawer } from "../components/SessionDetailDrawer";
import { duration, num, scoreColor } from "../lib/format";

export default function ExerciseDetailPage() {
  const { exercise = "" } = useParams();
  const { t, formatExercise, demoMode } = usePreferences();
  const [sessionId, setSessionId] = useState<number | null>(null);
  const { data, isLoading, error, refetch } = useOverview({ exercise, demo: demoMode });
  const c = useCopy(
    {
      back: "All exercises",
      overview: "Progress",
      scores: "Form score trend",
      reps: "Reps per session",
      tempo: "Concentric tempo",
      strength: "Load, volume and e1RM",
      holds: "Plank hold time",
      similarity: "Golden-rep similarity",
      prs: "Personal records",
      faults: "Faults",
      sessions: "Sessions",
      none: "No sessions for this exercise yet.",
      camera: "Camera",
      track: "Track this with the camera",
      guide: "Fault guide",
      volume: "Volume",
      e1rm: "Best e1RM",
      bestScore: "Best average score",
      maxReps: "Most reps in a session",
      hold: "Longest hold",
      spec: "Thresholds",
      signal: "Signal",
      start: "Start below",
      bottom: "Bottom below",
      lockout: "Lockout above",
    },
    {
      back: "كل التمارين",
      overview: "التقدم",
      scores: "اتجاه تقييم الأداء",
      reps: "التكرارات لكل جلسة",
      tempo: "زمن الطور المركّز",
      strength: "الحمل والحجم وe1RM",
      holds: "زمن ثبات البلانك",
      similarity: "تطابق التكرار المرجعي",
      prs: "الأرقام القياسية",
      faults: "الأخطاء",
      sessions: "الجلسات",
      none: "لا توجد جلسات لهذا التمرين بعد.",
      camera: "الكاميرا",
      track: "تتبّع بالكاميرا",
      guide: "دليل الأخطاء",
      volume: "الحجم",
      e1rm: "أفضل e1RM",
      bestScore: "أفضل متوسط تقييم",
      maxReps: "أكثر تكرارات في جلسة",
      hold: "أطول ثبات",
      spec: "الحدود",
      signal: "الإشارة",
      start: "البداية أقل من",
      bottom: "القاع أقل من",
      lockout: "الفتح أعلى من",
    },
  );

  const ex = data?.exercises[exercise];
  const spec = data?.specs[exercise];

  const avgScore = useMemo(() => {
    if (!ex || !ex.scores.length) return null;
    return ex.scores.reduce((s, p) => s + p.value, 0) / ex.scores.length;
  }, [ex]);

  return (
    <div className="pb-8">
      <div className="mb-3">
        <Link to="/dashboard" className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5 rtl-flip" />
          {c.back}
        </Link>
      </div>
      <PageHeader
        eyebrow={c.overview}
        title={formatExercise(exercise)}
        subtitle={ex ? `${ex.sessions} sessions · ${ex.total_reps} reps${ex.muscles.length ? ` · ${ex.muscles.join(", ")}` : ""}` : undefined}
        actions={
          <>
            <Link to={`/learn?q=${encodeURIComponent(formatExercise(exercise))}`} className="glass-btn px-3 py-1.5 text-xs">
              {c.guide}
            </Link>
            <Link
              to={`/coach?exercise=${exercise}`}
              className="px-3.5 py-1.5 rounded-xl text-sm font-semibold bg-[var(--accent-green)] text-[var(--bg-start)] hover:brightness-110 transition inline-flex items-center gap-1.5"
            >
              <Camera className="w-4 h-4" strokeWidth={1.75} />
              {c.track}
            </Link>
          </>
        }
      />

      {error && <ErrorPanel message={(error as Error).message} onRetry={() => void refetch()} />}
      {isLoading && !data && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      )}

      {data && !ex && <EmptyState title={c.none} body="Start a set and it will show up here with rep-by-rep detail." action={<Link to={`/coach?exercise=${exercise}`} className="glass-btn px-3 py-1.5 text-xs">{t.common.startSet}</Link>} />}

      {ex && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label={c.bestScore} value={avgScore !== null ? avgScore.toFixed(1) : "—"} unit="/100" spark={ex.scores.map((s) => s.value)} sparkColor={scoreColor(avgScore)} />
            <StatCard label={c.maxReps} value={String(ex.prs.max_reps_session ?? "—")} />
            <StatCard label={c.volume} value={ex.prs.max_volume_kg ? `${num(ex.prs.max_volume_kg, 1)} kg` : "—"} />
            <StatCard label={ex.holds.length ? c.hold : c.e1rm} value={ex.holds.length ? duration(ex.prs.longest_hold_s) : ex.prs.best_e1rm_kg ? `${num(ex.prs.best_e1rm_kg, 1)} kg` : "—"} />
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <SectionCard title={c.scores}>
              <TrendChart data={ex.scores} color="var(--accent-green)" unit="/100" domain={[0, 100]} description="Average form score per session." />
            </SectionCard>
            <SectionCard title={c.reps}>
              <BarsChart data={ex.reps_series} color="var(--accent-blue)" description="Reps completed per session." />
            </SectionCard>
            {ex.tempo.length > 0 && (
              <SectionCard title={c.tempo}>
                <TrendChart data={ex.tempo} color="var(--accent-teal)" unit="s" description="Average concentric time per session." />
              </SectionCard>
            )}
            {ex.holds.length > 0 && (
              <SectionCard title={c.holds}>
                <BarsChart data={ex.holds} color="var(--accent-amber)" unit="s" description="Plank hold seconds per session." />
              </SectionCard>
            )}
            {ex.similarity.length > 0 && (
              <SectionCard title={c.similarity}>
                <TrendChart data={ex.similarity} color="var(--accent-green)" unit="/100" domain={[0, 100]} description="Average DTW similarity to the golden rep per session." />
              </SectionCard>
            )}
            {(ex.e1rm.length > 0 || ex.volume.length > 0) && (
              <SectionCard title={c.strength}>
                <div className="space-y-4">
                  {ex.e1rm.length > 0 && <TrendChart data={ex.e1rm} color="var(--accent-amber)" unit="kg" description="Estimated one-rep max (Epley) per session." />}
                  {ex.volume.length > 0 && <BarsChart data={ex.volume} color="var(--accent-blue)" unit="kg" description="Total load volume per session." />}
                </div>
              </SectionCard>
            )}
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <SectionCard title={c.prs}>
              <dl className="space-y-2 text-sm">
                {ex.prs.max_reps_session !== undefined && <Pr label={c.maxReps} value={String(ex.prs.max_reps_session)} />}
                {ex.prs.best_avg_score !== undefined && <Pr label={c.bestScore} value={`${Math.round(ex.prs.best_avg_score)}/100`} />}
                {ex.prs.longest_hold_s !== undefined && <Pr label={c.hold} value={`${ex.prs.longest_hold_s}s`} />}
                {ex.prs.best_e1rm_kg !== undefined && <Pr label={c.e1rm} value={`${ex.prs.best_e1rm_kg} kg`} />}
                {ex.prs.max_volume_kg !== undefined && <Pr label={c.volume} value={`${ex.prs.max_volume_kg} kg`} />}
              </dl>
            </SectionCard>
            <SectionCard title={c.faults}>
              <div className="flex flex-wrap gap-1.5">
                {ex.faults_human.length ? (
                  ex.faults_human.map((f) => (
                    <Link key={f.key} to={`/learn?q=${encodeURIComponent(f.label)}`}>
                      <Chip tone="warn">{f.label} × {f.count}</Chip>
                    </Link>
                  ))
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">No fault events in the log for this exercise.</p>
                )}
              </div>
            </SectionCard>
            <SectionCard title={c.camera}>
              {spec ? (
                <div className="text-xs space-y-1.5 text-[var(--text-muted)]">
                  <p className="text-[var(--text-secondary)]">{spec.camera_hint}</p>
                  <div className="grid grid-cols-2 gap-1.5 mt-2 font-mono-num">
                    <span>{c.signal}: {spec.signal}</span>
                    <span>{c.start}: {spec.start_below}°</span>
                    <span>{c.bottom}: {spec.bottom_below}°</span>
                    <span>{c.lockout}: {spec.lockout_above}°</span>
                  </div>
                  <Link to={`/coach?exercise=${exercise}`} className="glass-btn inline-block mt-2 px-2.5 py-1.5">
                    {c.track}
                  </Link>
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">No camera spec for this exercise.</p>
              )}
            </SectionCard>
          </div>

          <SectionCard title={c.sessions}>
            <SessionsTable days={null} exercise={exercise} day={null} demo={demoMode} onOpen={setSessionId} />
          </SectionCard>
        </div>
      )}

      <SessionDetailDrawer sessionId={sessionId} onClose={() => setSessionId(null)} demo={demoMode} />
    </div>
  );
}

function Pr({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-[var(--glass-border)] pb-1.5 last:border-0">
      <dt className="text-[var(--text-muted)]">{label}</dt>
      <dd className="font-mono-num">{value}</dd>
    </div>
  );
}
