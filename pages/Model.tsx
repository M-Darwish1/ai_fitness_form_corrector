import { useMemo, useState } from "react";
import { AlertTriangle, FlaskConical, ShieldCheck } from "lucide-react";
import { PageHeader, SectionCard, Chip, Tabs, CopyButton, ErrorPanel, StatCard } from "../components/ui";
import { BarsChart, ConfusionHeatmap } from "../components/charts";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";
import { useCoachEval, useMcp, useModel } from "../api/hooks";

const COPY = {
  en: {
    eyebrow: "Measured on held-out windows · no rounding up",
    title: "Model & coach quality",
    subtitle:
      "Numbers come straight from classifier.manifest.json, classification_report.csv, real_evaluation_report.txt and coach_eval_baseline.json.",
    accuracy: "Classifier accuracy",
    coach: "Coach quality",
    mcp: "MCP tools",
    heldOut: "Held-out windows",
    real: "Real recordings",
    synthetic: "Synthetic windows",
    windows: "windows",
    honest: "Honest reporting",
    honestBody:
      "Overall held-out accuracy is 98.5%, real-video accuracy is 97.0%. These are not rounded to 99%. The gap tells you how the model behaves on real camera footage, not just synthetic poses.",
    perClass: "Per-class accuracy",
    report: "Classification report",
    class: "Class",
    support: "Support",
    precision: "Precision",
    recall: "Recall",
    f1: "F1",
    specificity: "Specificity",
    confusion: "Confusion matrix",
    confusionNote: "Rows are the true label. The green diagonal is correct; red cells are confusions.",
    realReport: "Real-recording evaluation report",
    gate: "Champion / challenger gate",
    gateBody:
      "A retrained model only replaces the champion if it matches or beats the incumbent on a fixed synthetic suite and a real-recording suite within tolerance. The browser MLP is the exported champion.",
    seed: "Eval seed",
    tol: "Tolerances",
    net: "Architecture",
    classes: "Classes",
    benchNote: "Bench note",
    meta: "Training metadata",
    version: "Version",
    created: "Created",
    samples: "Samples / class",
    collected: "Collected train rows",
    epochs: "Epochs",
    sha: "Training data SHA-256",
    passRate: "Scenario pass rate",
    passed: "Passed",
    scenarios: "Scenarios",
    runs: "Runs",
    latency: "Latency p50 / p95",
    byCategory: "By category",
    prompt: "Prompt",
    currentPrompt: "Current prompt",
    baselinePrompt: "Baseline prompt",
    fingerprint: "fingerprint",
    versionLabel: "version",
    fingerprintDiffers: "The current prompt fingerprint differs from the baseline run. Treat the baseline as a reference, not a guarantee.",
    fingerprintSame: "Current prompt matches the baseline fingerprint.",
    baselineNote:
      "The coach baseline is a scripted scenario suite run against the local model. It checks citations, gated actions, and refusal behaviour — not exercise science.",
    tools: "Tools",
    toolName: "Name",
    toolDesc: "Description",
    schema: "Input schema",
    server: "Server",
    protocols: "Protocol versions",
    configs: "Client configs",
    configDesktop: "Claude Desktop config",
    configCode: "Claude Code config",
    resources: "Resources",
    emptyReal: "No real-recording report found.",
  },
  ar: {
    eyebrow: "قياس على نوافذ محجوزة · بدون تقريب",
    title: "النموذج وجودة المدرب",
    subtitle:
      "الأرقام من ملفات classifier.manifest.json و classification_report.csv و real_evaluation_report.txt و coach_eval_baseline.json مباشرة.",
    accuracy: "دقة المصنّف",
    coach: "جودة المدرب",
    mcp: "أدوات MCP",
    heldOut: "نوافذ محجوزة",
    real: "تسجيلات حقيقية",
    synthetic: "نوافذ صناعية",
    windows: "نافذة",
    honest: "عرض صادق",
    honestBody:
      "دقة العينة المحجوزة الكلية 98.5%، ودقة الفيديو الحقيقي 97.0%. لا نقرّبها إلى 99%. الفارق يوضح سلوك النموذج على لقطات الكاميرا الحقيقية لا الأوضاع الصناعية فقط.",
    perClass: "الدقة لكل فئة",
    report: "تقرير التصنيف",
    class: "الفئة",
    support: "العدد",
    precision: "الدقة",
    recall: "الاستدعاء",
    f1: "F1",
    specificity: "التخصيص",
    confusion: "مصفوفة الالتباس",
    confusionNote: "الصفوف هي التسمية الحقيقية. القطر الأخضر صحيح؛ الخلايا الحمراء التباس.",
    realReport: "تقرير تقييم التسجيلات الحقيقية",
    gate: "بوابة البطل / المتحدي",
    gateBody:
      "لا يستبدل النموذج المدرب إلا إذا ساوى أو تجاوز النموذج الحالي على مجموعة صناعية ثابتة ومجموعة تسجيلات حقيقية ضمن هامش مسموح. نموذج المتصفح هو البطل المصدَّر.",
    seed: "بذرة التقييم",
    tol: "الهوامش",
    net: "البنية",
    classes: "الفئات",
    benchNote: "ملاحظة القياس",
    meta: "بيانات التدريب",
    version: "الإصدار",
    created: "التاريخ",
    samples: "عينة / فئة",
    collected: "صفوف تدريب مجمعة",
    epochs: "الدورات",
    sha: "بصمة بيانات التدريب",
    passRate: "نسبة نجاح السيناريوهات",
    passed: "نجح",
    scenarios: "سيناريو",
    runs: "تشغيل",
    latency: "الكمون p50 / p95",
    byCategory: "حسب الفئة",
    prompt: "الموجه",
    currentPrompt: "الموجه الحالي",
    baselinePrompt: "موجه الأساس",
    fingerprint: "البصمة",
    versionLabel: "الإصدار",
    fingerprintDiffers: "بصمة الموجه الحالي تختلف عن تشغيل الأساس. اعتبر الأساس مرجعاً لا ضماناً.",
    fingerprintSame: "الموجه الحالي يطابق بصمة الأساس.",
    baselineNote:
      "أساس المدرب هو مجموعة سيناريوهات نصية تُشغَّل على النموذج المحلي. تفحص الاستشهادات والإجراءات المؤكدة وسلوك الرفض — وليست علماً رياضياً.",
    tools: "الأدوات",
    toolName: "الاسم",
    toolDesc: "الوصف",
    schema: "مخطط الإدخال",
    server: "الخادم",
    protocols: "إصدارات البروتوكول",
    configs: "إعدادات العملاء",
    configDesktop: "إعداد Claude Desktop",
    configCode: "إعداد Claude Code",
    resources: "الموارد",
    emptyReal: "لا يوجد تقرير تسجيلات حقيقية.",
  },
};

type Tab = "accuracy" | "coach" | "mcp";

function pct(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export default function Model() {
  const c = useCopy(COPY.en, COPY.ar);
  const { formatExercise } = usePreferences();
  const model = useModel();
  const coachEval = useCoachEval();
  const mcp = useMcp();
  const [tab, setTab] = useState<Tab>("accuracy");

  const manifest = model.data?.manifest;
  const evalData = manifest?.eval;

  const classBars = useMemo(() => {
    return (model.data?.classification_report ?? [])
      .slice()
      .sort((a, b) => (b.support ?? 0) - (a.support ?? 0))
      .map((row) => ({ label: formatExercise(row.exercise), value: row.accuracy * 100 }));
  }, [model.data?.classification_report, formatExercise]);

  const baseline = coachEval.data?.baseline;
  const baselineSummary = baseline?.summary;
  const categoryBars = useMemo(
    () =>
      Object.entries(baselineSummary?.by_category ?? {}).map(([k, v]) => ({
        label: k,
        value: v.pass_rate * 100,
      })),
    [baselineSummary],
  );

  const fingerprintsMatch =
    Boolean(coachEval.data?.current_prompt_fingerprint) &&
    coachEval.data?.current_prompt_fingerprint === baseline?.prompt_fingerprint;

  return (
    <div className="max-w-[1300px] mx-auto px-4 md:px-6 py-6">
      <PageHeader eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} />

      <Tabs
        tabs={[
          { value: "accuracy", label: c.accuracy },
          { value: "coach", label: c.coach },
          { value: "mcp", label: `${c.mcp}${mcp.data ? ` (${mcp.data.tools.length})` : ""}` },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "accuracy" ? (
        model.isLoading ? (
          <div className="grid md:grid-cols-3 gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="glass-base rounded-[22px] h-28 animate-pulse" />
            ))}
          </div>
        ) : model.isError ? (
          <ErrorPanel message={String(model.error)} onRetry={() => void model.refetch()} />
        ) : (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <StatCard
                label={c.heldOut}
                value={evalData ? pct(evalData.overall) : "—"}
                hint={`${evalData?.n_windows ?? 0} ${c.windows}`}
                sparkColor="var(--accent-green)"
              />
              <StatCard
                label={c.real}
                value={evalData ? pct(evalData.real_overall) : "—"}
                hint={`${evalData?.n_real ?? 0} ${c.windows}`}
                sparkColor="var(--accent-blue)"
              />
              <StatCard
                label={c.synthetic}
                value={evalData ? pct(evalData.synth_overall) : "—"}
                hint="synthetic hold-out suite"
                sparkColor="var(--accent-teal)"
              />
            </div>

            <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
              <div className="space-y-4">
                <SectionCard title={c.perClass}>
                  <BarsChart
                    data={classBars}
                    unit="%"
                    domain={[0, 100]}
                    height={230}
                    color="var(--accent-green)"
                    description="Per-class classifier accuracy on the held-out windows, ordered by support."
                  />
                </SectionCard>

                <SectionCard title={c.confusion}>
                  <ConfusionHeatmap
                    labels={model.data?.confusion_matrix.labels ?? []}
                    matrix={model.data?.confusion_matrix.matrix ?? []}
                  />
                  <p className="text-[11px] text-[var(--text-muted)] mt-2">{c.confusionNote}</p>
                </SectionCard>

                <SectionCard title={c.report}>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-[var(--text-dim)]">
                          <th className="text-start font-medium py-1.5 pe-3">{c.class}</th>
                          <th className="text-end font-medium py-1.5 pe-3">{c.support}</th>
                          <th className="text-end font-medium py-1.5 pe-3">{c.precision}</th>
                          <th className="text-end font-medium py-1.5 pe-3">{c.recall}</th>
                          <th className="text-end font-medium py-1.5 pe-3">{c.f1}</th>
                          <th className="text-end font-medium py-1.5">{c.specificity}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(model.data?.classification_report ?? []).map((row) => (
                          <tr key={row.exercise} className="border-t border-[var(--glass-border)]">
                            <td className="py-1.5 pe-3">{formatExercise(row.exercise)}</td>
                            <td className="py-1.5 pe-3 text-end font-mono-num">{row.support}</td>
                            <td className="py-1.5 pe-3 text-end font-mono-num">{pct(row.precision)}</td>
                            <td className="py-1.5 pe-3 text-end font-mono-num">{pct(row.recall)}</td>
                            <td className="py-1.5 pe-3 text-end font-mono-num">{pct(row.f1_score)}</td>
                            <td className="py-1.5 text-end font-mono-num">{pct(row.specificity)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </SectionCard>

                <SectionCard title={c.realReport}>
                  {model.data?.real_evaluation_report ? (
                    <pre className="text-[11px] leading-relaxed whitespace-pre-wrap max-h-72 overflow-auto rounded-xl bg-[var(--surface-control)] border border-[var(--glass-border)] p-3 font-mono text-[var(--text-muted)]">
                      {model.data.real_evaluation_report}
                    </pre>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)]">{c.emptyReal}</p>
                  )}
                </SectionCard>
              </div>

              <div className="space-y-4">
                <SectionCard title={c.honest}>
                  <div className="flex items-start gap-2">
                    <FlaskConical className="w-4 h-4 text-[var(--accent-teal)] mt-0.5 shrink-0" strokeWidth={1.75} />
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">{c.honestBody}</p>
                  </div>
                </SectionCard>

                <SectionCard title={c.gate}>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">{c.gateBody}</p>
                  <dl className="mt-2 space-y-1 text-[11px]">
                    <Row label={c.seed} value={String(model.data?.gate.eval_seed ?? "—")} />
                    <Row
                      label={c.tol}
                      value={`±${model.data?.gate.tol_overall ?? "—"} overall · ±${model.data?.gate.tol_class ?? "—"} class`}
                    />
                    <Row
                      label={c.net}
                      value={`${model.data?.gate.ndim ?? "—"} → ${model.data?.gate.hidden_units ?? "—"} → ${model.data?.gate.ml_classes.length ?? "—"}`}
                    />
                    <Row label={c.classes} value={(model.data?.gate.ml_classes ?? []).map(formatExercise).join(", ")} />
                  </dl>
                  {model.data?.gate.bench_note && (
                    <p className="mt-2 text-[11px] text-[var(--text-dim)] flex items-start gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {model.data.gate.bench_note}
                    </p>
                  )}
                </SectionCard>

                <SectionCard title={c.meta}>
                  <dl className="space-y-1 text-[11px]">
                    <Row label={c.version} value={manifest?.model_version ?? "—"} />
                    <Row label={c.created} value={manifest?.created_at ?? "—"} />
                    <Row label={c.samples} value={String(manifest?.samples_per_class ?? "—")} />
                    <Row label={c.collected} value={String(manifest?.n_collected_train ?? "—")} />
                    <Row label={c.epochs} value={String(manifest?.epochs ?? "—")} />
                    <Row label={c.seed} value={String(manifest?.seed ?? "—")} />
                  </dl>
                  {manifest?.training_data_sha256 && (
                    <div className="mt-2 text-[10px] text-[var(--text-dim)] break-all font-mono">
                      {c.sha}: {manifest.training_data_sha256}
                    </div>
                  )}
                </SectionCard>
              </div>
            </div>
          </div>
        )
      ) : tab === "coach" ? (
        coachEval.isLoading ? (
          <div className="glass-base rounded-[22px] h-40 animate-pulse" />
        ) : coachEval.isError ? (
          <ErrorPanel message={String(coachEval.error)} onRetry={() => void coachEval.refetch()} />
        ) : (
          <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
            <div className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <StatCard label={c.passRate} value={baselineSummary ? pct(baselineSummary.pass_rate) : "—"} />
                <StatCard
                  label={c.passed}
                  value={String(baselineSummary?.passed ?? "—")}
                  hint={`${baselineSummary ? Object.keys(baselineSummary.by_category).length : 0} categories`}
                />
                <StatCard label={c.scenarios} value={String(baseline?.scenarios ?? "—")} hint={`${c.runs}: ${baseline?.runs ?? "—"}`} />
              </div>

              <SectionCard title={c.byCategory}>
                {categoryBars.length ? (
                  <BarsChart
                    data={categoryBars}
                    unit="%"
                    domain={[0, 100]}
                    height={230}
                    color="var(--accent-blue)"
                    description="Pass rate per scenario category for the coach baseline."
                  />
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">—</p>
                )}
              </SectionCard>

              <SectionCard title={c.baselineNote}>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{c.baselineNote}</p>
              </SectionCard>
            </div>

            <div className="space-y-4">
              <SectionCard title={c.latency}>
                <div className="text-2xl font-mono-num font-semibold">
                  {baselineSummary?.latency_p50_s !== undefined
                    ? `${baselineSummary.latency_p50_s.toFixed(1)}s`
                    : "—"}
                  <span className="text-xs text-[var(--text-muted)] font-normal ms-1">p50</span>
                </div>
                <div className="text-xs text-[var(--text-muted)] font-mono-num">
                  p95 {baselineSummary?.latency_p95_s !== undefined ? `${baselineSummary.latency_p95_s.toFixed(1)}s` : "—"}
                </div>
                <div className="text-[10px] text-[var(--text-dim)] mt-1">
                  {baseline?.started ?? ""} {baseline?.duration_s ? `· ${Math.round(baseline.duration_s)}s run` : ""}
                </div>
              </SectionCard>

              <SectionCard title={c.prompt}>
                <div className="space-y-2 text-[11px]">
                  <div>
                    <div className="text-[var(--text-dim)]">{c.currentPrompt} · {c.versionLabel}</div>
                    <div className="font-mono-num">{coachEval.data?.current_prompt_version ?? "—"}</div>
                    <div className="font-mono text-[10px] text-[var(--text-dim)] break-all">
                      {coachEval.data?.current_prompt_fingerprint ?? "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--text-dim)]">{c.baselinePrompt} · {c.versionLabel}</div>
                    <div className="font-mono-num">{baseline?.prompt_version ?? "—"}</div>
                    <div className="font-mono text-[10px] text-[var(--text-dim)] break-all">
                      {baseline?.prompt_fingerprint ?? "—"}
                    </div>
                  </div>
                </div>
                <div className="mt-2">
                  <Chip tone={fingerprintsMatch ? "good" : "warn"}>
                    {fingerprintsMatch ? c.fingerprintSame : c.fingerprintDiffers}
                  </Chip>
                </div>
              </SectionCard>
            </div>
          </div>
        )
      ) : mcp.isLoading ? (
        <div className="glass-base rounded-[22px] h-40 animate-pulse" />
      ) : mcp.isError ? (
        <ErrorPanel message={String(mcp.error)} onRetry={() => void mcp.refetch()} />
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
          <SectionCard
            title={`${c.tools} (${mcp.data?.tools.length ?? 0})`}
            subtitle={mcp.data?.server_info.name ? `${c.server}: ${String(mcp.data.server_info.name)}` : undefined}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[var(--text-dim)]">
                    <th className="text-start font-medium py-1.5 pe-3">{c.toolName}</th>
                    <th className="text-start font-medium py-1.5">{c.toolDesc}</th>
                  </tr>
                </thead>
                <tbody>
                  {(mcp.data?.tools ?? []).map((tool) => (
                    <tr key={tool.name} className="border-t border-[var(--glass-border)] align-top">
                      <td className="py-1.5 pe-3 font-mono text-[11px] whitespace-nowrap">{tool.name}</td>
                      <td className="py-1.5 text-[var(--text-muted)]">
                        {tool.description ?? "—"}
                        {(tool.inputSchema ?? tool.input_schema) ? (
                          <details className="mt-1">
                            <summary className="text-[10px] text-[var(--text-dim)] cursor-pointer">{c.schema}</summary>
                            <pre className="text-[10px] font-mono whitespace-pre-wrap mt-1 max-h-40 overflow-auto">
                              {JSON.stringify(tool.inputSchema ?? tool.input_schema, null, 2)}
                            </pre>
                          </details>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <div className="space-y-4">
            <SectionCard title={c.server}>
              <dl className="space-y-1 text-[11px]">
                {Object.entries(mcp.data?.server_info ?? {}).map(([k, v]) => (
                  <Row key={k} label={k} value={typeof v === "string" ? v : JSON.stringify(v)} />
                ))}
                <Row label={c.protocols} value={(mcp.data?.protocol_versions ?? []).join(", ")} />
              </dl>
            </SectionCard>

            <SectionCard title={c.configDesktop} actions={<CopyButton text={mcp.data?.configs.claude_desktop ?? ""} />}>
              <pre className="text-[10px] font-mono whitespace-pre-wrap max-h-64 overflow-auto rounded-lg bg-[var(--surface-control)] border border-[var(--glass-border)] p-2.5">
                {mcp.data?.configs.claude_desktop ?? "—"}
              </pre>
            </SectionCard>

            <SectionCard title={c.configCode} actions={<CopyButton text={mcp.data?.configs.claude_code ?? ""} />}>
              <pre className="text-[10px] font-mono whitespace-pre-wrap max-h-64 overflow-auto rounded-lg bg-[var(--surface-control)] border border-[var(--glass-border)] p-2.5">
                {mcp.data?.configs.claude_code ?? "—"}
              </pre>
            </SectionCard>

            <div className="text-[10px] text-[var(--text-dim)] flex items-start gap-1.5 px-1">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              MCP tools can read your local training data and act on it. Only connect clients you trust.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-[var(--text-dim)] shrink-0">{label}</dt>
      <dd className="font-mono-num text-end break-words">{value}</dd>
    </div>
  );
}
