import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ChevronRight, Dumbbell, Play, Sparkle } from "lucide-react";
import { PageHeader, SectionCard, Chip, inputCls } from "../components/ui";
import { GlassCard } from "../components/GlassPrimitives";
import { Reveal } from "../components/Reveal";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";
import { WorkoutProgram, type ProgramBlock } from "../core/program";

const COPY = {
  en: {
    eyebrow: "Plan the session · text syntax",
    title: "Programs",
    subtitle:
      "Write a plan in plain text, check the parsed blocks, then run it in the live coach. One block = one exercise.",
    name: "Program name",
    plan: "Plan",
    syntax: "Syntax",
    syntaxBody: "exercise sets x reps [rest seconds], separated by new lines or commas. Holds use seconds: plank 2x40s.",
    examples: "Examples",
    templates: "Templates",
    legDay: "Leg day",
    pushDay: "Push day",
    core: "Core finisher",
    preview: "Parsed plan",
    empty: "Start typing a plan to see the parsed blocks.",
    blocks: "blocks",
    sets: "sets",
    rest: "rest",
    hold: "hold",
    reps: "reps",
    start: "Start in live coach",
    errorTitle: "The plan needs a fix",
    overview: "Overview",
    defaultName: "Training plan",
    templateLeg: "squat 4x8 rest 90\nlunge 3x10 rest 60\ndeadlift 3x6 rest 120\nplank 3x40s rest 45",
    templatePush: "bench 4x8 rest 90\npushup 3x12 rest 60\nshoulder_press 3x10 rest 75\ncurl 2x12 rest 45",
    templateCore: "plank 3x45s rest 30\npushup 2x10 rest 45\nlunge 2x8 rest 45",
    cameraNote: "Blocks run one set at a time in the live coach. Auto-detect is paused during a program.",
  },
  ar: {
    eyebrow: "خطط للجلسة · بصيغة نصية",
    title: "البرامج",
    subtitle:
      "اكتب الخطة كنص بسيط، راجع الكتل المستخرجة، ثم شغّلها في المدرب المباشر. كل كتلة = تمرين واحد.",
    name: "اسم البرنامج",
    plan: "الخطة",
    syntax: "الصيغة",
    syntaxBody: "تمرين عدد المجموعات x التكرارات [راحة بالثواني]، مفصولة بأسطر أو فواصل. للثبات استخدم الثواني: plank 2x40s.",
    examples: "أمثلة",
    templates: "قوالب",
    legDay: "يوم الأرجل",
    pushDay: "يوم الدفع",
    core: "ختام الكور",
    preview: "الخطة بعد التحليل",
    empty: "اكتب الخطة لعرض الكتل.",
    blocks: "كتل",
    sets: "مجموعات",
    rest: "راحة",
    hold: "ثبات",
    reps: "تكرار",
    start: "ابدأ في المدرب المباشر",
    errorTitle: "الخطة تحتاج تصحيحاً",
    overview: "الملخص",
    defaultName: "خطة تدريب",
    templateLeg: "squat 4x8 rest 90\nlunge 3x10 rest 60\ndeadlift 3x6 rest 120\nplank 3x40s rest 45",
    templatePush: "bench 4x8 rest 90\npushup 3x12 rest 60\nshoulder_press 3x10 rest 75\ncurl 2x12 rest 45",
    templateCore: "plank 3x45s rest 30\npushup 2x10 rest 45\nlunge 2x8 rest 45",
    cameraNote: "تُنفَّذ الكتل مجموعة واحدة في كل مرة في المدرب المباشر. الكشف التلقائي متوقف أثناء البرنامج.",
  },
};

interface StoredProgram {
  title: string;
  blocks: Array<{ exercise: string; sets: number; reps?: number; hold_s?: number; rest_s: number }>;
  created_at: string;
}

export default function Programs() {
  const c = useCopy(COPY.en, COPY.ar);
  const { t } = usePreferences();
  const navigate = useNavigate();
  const [name, setName] = useState(c.defaultName);
  const [plan, setPlan] = useState(c.templateLeg);

  const parsed = useMemo(() => {
    try {
      const prog = WorkoutProgram.parse(plan);
      return { prog, error: null as string | null };
    } catch (err) {
      return { prog: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [plan]);

  const blocks: ProgramBlock[] = parsed.prog?.blocks ?? [];

  const start = () => {
    if (!parsed.prog) return;
    const stored: StoredProgram = {
      title: name.trim() || c.defaultName,
      blocks: parsed.prog.blocks.map((b) => ({
        exercise: b.exercise,
        sets: b.sets,
        reps: b.reps,
        hold_s: b.hold_s,
        rest_s: b.rest_s,
      })),
      created_at: new Date().toISOString(),
    };
    localStorage.setItem("afc_program_v1", JSON.stringify(stored));
    navigate("/coach");
  };

  const template = (text: string) => setPlan(text);

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-6">
      <PageHeader eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} />

      <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
        <div className="space-y-4">
          <SectionCard
            title={c.plan}
            actions={
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => template(c.templateLeg)} className="glass-btn px-2.5 py-1 text-[11px]">
                  {c.legDay}
                </button>
                <button type="button" onClick={() => template(c.templatePush)} className="glass-btn px-2.5 py-1 text-[11px]">
                  {c.pushDay}
                </button>
                <button type="button" onClick={() => template(c.templateCore)} className="glass-btn px-2.5 py-1 text-[11px]">
                  {c.core}
                </button>
              </div>
            }
          >
            <label className="block mb-2">
              <span className="block text-[11px] text-[var(--text-muted)] mb-1">{c.name}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} maxLength={80} />
            </label>
            <label className="block">
              <span className="sr-only">{c.plan}</span>
              <textarea
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                rows={8}
                spellCheck={false}
                className={`${inputCls} font-mono text-[13px] leading-6 resize-y`}
                placeholder={c.templateLeg}
              />
            </label>
            <div className="mt-2 text-[11px] text-[var(--text-muted)]">
              <span className="font-medium text-[var(--text-primary)]">{c.syntax}:</span> {c.syntaxBody}
            </div>
            {parsed.error ? (
              <div className="mt-3 rounded-xl border border-[var(--accent-red)]/35 bg-[var(--accent-red)]/10 p-3">
                <div className="text-xs font-medium text-[var(--accent-red)] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" /> {c.errorTitle}
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-1 font-mono">{parsed.error}</p>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Chip tone="good">
                  <CheckCircle2 className="w-3 h-3" /> {blocks.length} {c.blocks}
                </Chip>
                <span className="text-[11px] text-[var(--text-muted)]">{parsed.prog?.overview()}</span>
              </div>
            )}
          </SectionCard>

          <SectionCard title={c.preview}>
            {blocks.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">{c.empty}</p>
            ) : (
              <ol className="space-y-2 stagger">
                {blocks.map((b, idx) => (
                  <li
                    key={`${b.exercise}-${idx}`}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] px-3 py-2"
                  >
                    <span className="w-6 h-6 rounded-full border border-[var(--glass-border)] text-[11px] font-mono-num flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-medium">{t.exercises[b.exercise]}</span>
                    <span className="text-xs text-[var(--text-muted)] font-mono-num">
                      {b.sets} × {b.hold_s !== undefined ? `${b.hold_s}s` : `${b.reps}`}
                    </span>
                    <span className="text-xs text-[var(--text-muted)] ms-auto font-mono-num">
                      {c.rest} {b.rest_s}s
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={start}
                disabled={!parsed.prog || blocks.length === 0}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/15 text-[var(--accent-green)] hover:bg-[var(--accent-green)]/20 disabled:opacity-40 inline-flex items-center gap-1.5"
              >
                <Play className="w-4 h-4" /> {c.start}
                <ChevronRight className="w-3.5 h-3.5 rtl-flip" />
              </button>
              <span className="text-[11px] text-[var(--text-dim)]">{c.cameraNote}</span>
            </div>
          </SectionCard>
        </div>

        <div className="space-y-4">
          <Reveal>
            <GlassCard className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <Dumbbell className="w-4 h-4 text-[var(--accent-teal)]" strokeWidth={1.75} />
              <h2 className="text-sm font-semibold">{c.syntax}</h2>
            </div>
            <ul className="space-y-1.5 text-[11px] text-[var(--text-muted)]">
              <li><code className="font-mono text-[var(--text-primary)]">squat 3x10 rest 60</code> — 3 sets of 10, 60 s rest</li>
              <li><code className="font-mono text-[var(--text-primary)]">plank 2x40s</code> — two 40 s holds</li>
              <li><code className="font-mono text-[var(--text-primary)]">bench 4x8, curl 2x12</code> — comma or new line</li>
              <li>Names accept aliases: push-up, bench press, OHP, pull-up, bicep curl.</li>
              <li>Sets 1–10 · reps 1–100 · holds 5–600 s · rest up to 900 s.</li>
            </ul>
          </GlassCard>
          </Reveal>

          <Reveal>
          <GlassCard className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <Sparkle className="w-4 h-4 text-[var(--accent-amber)]" strokeWidth={1.75} />
              <h2 className="text-sm font-semibold">{c.templates}</h2>
            </div>
            <div className="space-y-2">
              <TemplateButton label={c.legDay} text={c.templateLeg} onClick={template} />
              <TemplateButton label={c.pushDay} text={c.templatePush} onClick={template} />
              <TemplateButton label={c.core} text={c.templateCore} onClick={template} />
            </div>
          </GlassCard>
          </Reveal>
        </div>
      </div>
    </div>
  );
}

function TemplateButton({ label, text, onClick }: { label: string; text: string; onClick: (text: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onClick(text)}
      className="lift w-full text-start rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] px-3 py-2 hover:border-[var(--accent-teal)]/40"
    >
      <span className="block text-xs font-medium">{label}</span>
      <span className="block text-[10px] text-[var(--text-muted)] font-mono truncate mt-0.5">
        {text.split("\n").join(" · ")}
      </span>
    </button>
  );
}
