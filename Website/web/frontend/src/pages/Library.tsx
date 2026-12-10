import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Filter,
  Home,
  Loader2,
  Search,
  X,
} from "lucide-react";
import { PageHeader, SectionCard, Chip, EmptyState, ErrorPanel, Modal, inputCls } from "../components/ui";
import { GlassCard } from "../components/GlassPrimitives";
import { Reveal } from "../components/Reveal";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";
import { useExerciseDetail, useExerciseMeta, useExercises, usePlates } from "../api/hooks";
import type { ExerciseListItem } from "../lib/types";

const COPY = {
  en: {
    eyebrow: "876 exercises · real catalogue",
    title: "Exercise library",
    subtitle:
      "Search the local exercise database, check technique notes, then jump straight into camera tracking for the nine trackable lifts.",
    search: "Search exercises",
    muscle: "Muscle",
    equipment: "Equipment",
    level: "Level",
    mechanic: "Mechanic",
    trackableOnly: "Trackable with the camera only",
    any: "Any",
    results: "results",
    page: "Page",
    of: "of",
    prev: "Previous",
    next: "Next",
    empty: "No exercises match these filters.",
    trackable: "Camera trackable",
    details: "Details",
    instructions: "How to perform",
    primary: "Primary muscles",
    secondary: "Secondary",
    noInstructions: "No instructions stored for this entry.",
    track: "Track this with the camera",
    alternatives: "Home alternatives",
    alternativesBody: "Bodyweight swaps and low-equipment options from the knowledge base.",
    plateTitle: "Plate calculator",
    plateTarget: "Target weight",
    plateBar: "Bar",
    plateResult: "Per side",
    plateEmpty: "Enter a weight above the empty bar.",
    plateNote: "Uses the standard 20 kg bar by default; change it for a lighter bar.",
    all: "All",
  },
  ar: {
    eyebrow: "876 تمريناً · كتالوج حقيقي",
    title: "مكتبة التمارين",
    subtitle:
      "ابحث في قاعدة التمارين المحلية، راجع ملاحظات الأداء، ثم انتقل مباشرة لتتبع الكاميرا للتمارين التسعة القابلة للتتبع.",
    search: "ابحث في التمارين",
    muscle: "العضلة",
    equipment: "الأداة",
    level: "المستوى",
    mechanic: "النوع",
    trackableOnly: "القابل للتتبع بالكاميرا فقط",
    any: "الكل",
    results: "نتيجة",
    page: "صفحة",
    of: "من",
    prev: "السابق",
    next: "التالي",
    empty: "لا توجد تمارين تطابق هذه المرشحات.",
    trackable: "قابل للتتبع بالكاميرا",
    details: "التفاصيل",
    instructions: "طريقة الأداء",
    primary: "العضلات الأساسية",
    secondary: "العضلات المساعدة",
    noInstructions: "لا توجد تعليمات محفوظة لهذا التمرين.",
    track: "تتبّع بالكاميرا",
    alternatives: "بدائل منزلية",
    alternativesBody: "بدائل بوزن الجسم وخيارات بأدوات بسيطة من قاعدة المعرفة.",
    plateTitle: "حاسبة الأقراص",
    plateTarget: "الوزن المستهدف",
    plateBar: "البار",
    plateResult: "لكل جانب",
    plateEmpty: "أدخل وزناً أكبر من وزن البار.",
    plateNote: "يستخدم بار 20 كجم افتراضياً؛ غيّره لبار أخف.",
    all: "الكل",
  },
};

const PAGE_SIZE = 24;

export default function Library() {
  const c = useCopy(COPY.en, COPY.ar);
  const { t } = usePreferences();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [muscle, setMuscle] = useState("");
  const [equipment, setEquipment] = useState("");
  const [level, setLevel] = useState("");
  const [mechanic, setMechanic] = useState("");
  const [trackableOnly, setTrackableOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ExerciseListItem | null>(null);
  const [plateTarget, setPlateTarget] = useState("");
  const [barKg, setBarKg] = useState(20);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search.trim()), 280);
    return () => window.clearTimeout(id);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debounced, muscle, equipment, level, mechanic, trackableOnly]);

  const meta = useExerciseMeta();
  const list = useExercises({
    q: debounced,
    muscle,
    equipment,
    level,
    mechanic,
    trackableOnly,
    page,
    pageSize: PAGE_SIZE,
  });
  const detail = useExerciseDetail(selected?.id ?? null);

  const target = plateTarget.trim() === "" ? null : Number(plateTarget);
  const plates = usePlates(Number.isFinite(target) ? target : null, barKg);

  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));

  const trackableCount = useMemo(
    () => (list.data?.items ?? []).filter((e) => e.trackable_exercise).length,
    [list.data],
  );

  const plateText = useMemo(() => {
    if (!plates.data) return "";
    return plates.data.text;
  }, [plates.data]);

  const openCoach = (key: string) => {
    navigate(`/coach?exercise=${encodeURIComponent(key)}`);
  };

  return (
    <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-6">
      <PageHeader
        eyebrow={c.eyebrow}
        title={c.title}
        subtitle={c.subtitle}
        actions={
          <Link to="/learn?q=home%20alternatives" className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
            <Home className="w-4 h-4" strokeWidth={1.75} /> {c.alternatives}
          </Link>
        }
      />

      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          <Reveal>
            <GlassCard className="p-3">
            <div className="flex flex-col gap-2">
              <div className="relative">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-dim)]" strokeWidth={1.75} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={c.search}
                  className={`${inputCls} ps-9`}
                  aria-label={c.search}
                />
                {search && (
                  <button type="button" onClick={() => setSearch("")} className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--text-dim)] hover:text-[var(--text-primary)]" aria-label="Clear search">
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <FilterSelect label={c.muscle} value={muscle} onChange={setMuscle} options={meta.data?.muscles ?? []} any={c.all} />
                <FilterSelect label={c.equipment} value={equipment} onChange={setEquipment} options={meta.data?.equipments ?? []} any={c.all} />
                <FilterSelect label={c.level} value={level} onChange={setLevel} options={meta.data?.levels ?? []} any={c.all} />
                <FilterSelect label={c.mechanic} value={mechanic} onChange={setMechanic} options={meta.data?.mechanics ?? []} any={c.all} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTrackableOnly((v) => !v)}
                  aria-pressed={trackableOnly}
                  className={`glass-btn px-2.5 py-1 text-[11px] inline-flex items-center gap-1.5 ${trackableOnly ? "text-[var(--accent-green)]" : ""}`}
                >
                  <Camera className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.trackableOnly}
                </button>
                <span className="text-[11px] text-[var(--text-muted)] font-mono-num">
                  {list.data?.total ?? 0} {c.results}
                </span>
                {trackableCount > 0 && (
                  <Chip tone="info">
                    <Camera className="w-3 h-3" /> {trackableCount} {c.trackable.toLowerCase()}
                  </Chip>
                )}
              </div>
            </div>
            </GlassCard>
          </Reveal>

          {list.isLoading && !list.data ? (
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] py-10 justify-center">
              <Loader2 className="w-4 h-4 animate-spin" /> {t.common.loading}
            </div>
          ) : list.isError ? (
            <ErrorPanel message={String(list.error)} onRetry={() => void list.refetch()} />
          ) : (list.data?.items.length ?? 0) === 0 ? (
            <GlassCard className="p-4">
              <EmptyState title={c.empty} />
            </GlassCard>
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2.5 stagger">
              {list.data?.items.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setSelected(ex)}
                  className="lift text-start rounded-[18px] border border-[var(--glass-border)] bg-[var(--surface-control)] p-3 hover:border-[var(--accent-teal)]/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium text-sm leading-snug">{ex.name}</div>
                    {ex.trackable_exercise && (
                      <Camera className="w-4 h-4 text-[var(--accent-green)] shrink-0" strokeWidth={1.75} aria-label={c.trackable} />
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-1 capitalize">
                    {[ex.equipment, ex.level, ex.mechanic].filter(Boolean).join(" · ")}
                  </div>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {ex.primaryMuscles.slice(0, 3).map((m) => (
                      <span key={m} className="rounded-full border border-[var(--glass-border)] px-1.5 py-0.5 text-[10px] text-[var(--text-dim)]">
                        {m}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--text-muted)] font-mono-num">
              {c.page} {page} {c.of} {pages}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="glass-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5 rtl-flip" /> {c.prev}
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
                disabled={page >= pages}
                className="glass-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1 disabled:opacity-40"
              >
                {c.next} <ChevronRight className="w-3.5 h-3.5 rtl-flip" />
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <SectionCard title={c.plateTitle}>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[11px] text-[var(--text-muted)] mb-1">{c.plateTarget} (kg)</span>
                <input
                  type="number"
                  min={0}
                  step={2.5}
                  value={plateTarget}
                  onChange={(e) => setPlateTarget(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block">
                <span className="block text-[11px] text-[var(--text-muted)] mb-1">{c.plateBar}</span>
                <select value={barKg} onChange={(e) => setBarKg(Number(e.target.value))} className={inputCls}>
                  <option value={20}>20 kg</option>
                  <option value={15}>15 kg</option>
                  <option value={10}>10 kg</option>
                  <option value={0}>none</option>
                </select>
              </label>
            </div>
            {plates.data ? (
              <div className="mt-2.5">
                <div className="text-[11px] text-[var(--text-dim)]">{c.plateResult}</div>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {plates.data.per_side.length ? (
                    plates.data.per_side.map((p) => (
                      <Chip key={p.kg} tone="info">
                        {p.kg} kg × {p.count}
                      </Chip>
                    ))
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">—</span>
                  )}
                </div>
                <div className="text-xs font-mono-num mt-2">{plateText}</div>
                <div className="text-[10px] text-[var(--text-dim)] mt-1">
                  loaded {plates.data.loaded_kg} kg / target {plates.data.target_kg} kg
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)] mt-2">{c.plateEmpty}</p>
            )}
            <p className="text-[10px] text-[var(--text-dim)] mt-2">{c.plateNote}</p>
          </SectionCard>

          <SectionCard title={c.alternatives}>
            <p className="text-[11px] text-[var(--text-muted)]">{c.alternativesBody}</p>
            <Link
              to="/learn?q=home%20alternatives"
              className="mt-2 inline-flex items-center gap-1 text-xs text-[var(--accent-blue)] hover:underline"
            >
              {c.alternatives} <ChevronRight className="w-3 h-3 rtl-flip" />
            </Link>
          </SectionCard>

          <Reveal>
            <GlassCard className="p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <Dumbbell className="w-3.5 h-3.5" /> {meta.data?.total ?? 876} exercises · {meta.data?.muscles.length ?? 0} muscles
              </div>
            </GlassCard>
          </Reveal>
        </div>
      </div>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.name ?? c.details} wide>
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              <Chip>{selected.equipment}</Chip>
              {selected.level && <Chip tone="info">{selected.level}</Chip>}
              {selected.mechanic && <Chip>{selected.mechanic}</Chip>}
              {selected.category && <Chip>{selected.category}</Chip>}
              {selected.trackable_exercise && (
                <Chip tone="good">
                  <Camera className="w-3 h-3" /> {c.trackable}
                </Chip>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1">{c.primary}</div>
                <div className="flex flex-wrap gap-1">
                  {selected.primaryMuscles.map((m) => (
                    <Chip key={m}>{m}</Chip>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1">{c.secondary}</div>
                <div className="flex flex-wrap gap-1">
                  {selected.secondaryMuscles.length ? (
                    selected.secondaryMuscles.map((m) => (
                      <Chip key={m}>{m}</Chip>
                    ))
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">—</span>
                  )}
                </div>
              </div>
            </div>

            {detail.isLoading ? (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="w-4 h-4 animate-spin" /> {t.common.loading}
              </div>
            ) : detail.data?.trackable_spec ? (
              <div className="rounded-xl border border-[var(--accent-green)]/30 bg-[var(--accent-green)]/10 p-3">
                <div className="text-xs font-medium text-[var(--accent-green)] mb-1">
                  {c.track} · {detail.data.trackable_spec.mode === "hold" ? "hold" : "reps"}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                  start &lt; {detail.data.trackable_spec.start_below}° · bottom &lt; {detail.data.trackable_spec.bottom_below}° ·
                  lockout &gt; {detail.data.trackable_spec.lockout_above}°
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {detail.data.trackable_spec.camera_hint}
                </div>
                <button
                  type="button"
                  onClick={() => openCoach(detail.data!.trackable_exercise!)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/15 px-3 py-1.5 text-xs font-semibold text-[var(--accent-green)] hover:bg-[var(--accent-green)]/20"
                >
                  <Camera className="w-3.5 h-3.5" /> {c.track}
                </button>
              </div>
            ) : null}

            <div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1">{c.instructions}</div>
              {selected.instructions.length ? (
                <ol className="space-y-1.5 list-decimal list-inside text-xs text-[var(--text-muted)] leading-relaxed">
                  {selected.instructions.map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">{c.noInstructions}</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  any,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  any: string;
}) {
  return (
    <label className="block">
      <span className="block text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)] mb-0.5">
        <Filter className="inline w-3 h-3 me-0.5" /> {label}
      </span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} capitalize`}>
        <option value="">{any}</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </label>
  );
}
