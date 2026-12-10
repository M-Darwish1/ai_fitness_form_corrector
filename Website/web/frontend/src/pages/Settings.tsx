import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  FlaskConical,
  HardDrive,
  Languages,
  Mic2,
  Palette,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import {
  PageHeader,
  SectionCard,
  Chip,
  Field,
  Segmented,
  Toggle,
  Modal,
  inputCls,
} from "../components/ui";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";
import {
  useAuthStatus,
  useDeleteData,
  useDoctor,
  useImportCsv,
  useSaveLlm,
  useSettings,
} from "../api/hooks";

const COPY = {
  en: {
    eyebrow: "Local-first defaults · nothing leaves your machine unless you ask",
    title: "Settings",
    subtitle:
      "Appearance, coaching cues, the local language model, and your data. Camera and microphone streams are never uploaded.",
    appearance: "Appearance & language",
    language: "Language",
    theme: "Theme",
    system: "System",
    dark: "Dark",
    light: "Light",
    glass: "Glass intensity",
    glassHint: "0 disables backdrop blur entirely and uses the solid fallback.",
    units: "Units",
    metric: "Metric (kg)",
    imperial: "Imperial (lb)",
    coaching: "Coaching behaviour",
    voice: "Spoken cues",
    voiceHint: "Uses the browser Speech Synthesis API. No audio leaves the device.",
    cues: "Show on-screen cues",
    demo: "Preview demo data",
    demoHint: "Charts and the dashboard use the bundled demo sessions instead of your log.",
    voicePick: "Voice",
    defaultVoice: "Browser default",
    llm: "Local language model",
    llmBody:
      "The coach runs on an OpenAI-compatible endpoint — usually Ollama on this machine. Leave the API key blank for local models; set it for a remote provider.",
    baseUrl: "Base URL",
    model: "Model",
    apiKey: "API key",
    keySaved: "A key is saved. Leave blank to keep it.",
    keyMissing: "No key saved.",
    saveLlm: "Save model settings",
    saving: "Saving…",
    saved: "Saved",
    test: "Run connection test",
    testing: "Testing…",
    doctorOk: "Endpoint reachable and model present.",
    doctorFail: "Endpoint check failed.",
    backend: "Backend",
    modelPresent: "Model present",
    ping: "Ping",
    coldLoad: "Cold load",
    models: "Models on server",
    remote: "Remote host",
    remoteWarn: "This endpoint is not localhost. Prompts and chat context will be sent to that host.",
    access: "Access",
    localMode: "Local mode — no sign-in required.",
    authMode: "Sign-in required",
    providers: "Providers",
    user: "Signed in as",
    data: "Data & storage",
    stored: "What is stored",
    storedLog: "workout_log.json — finished set summaries only.",
    storedProfile: "Profile database — facts you asked the coach to remember.",
    storedRefs: "Golden reps — numeric joint trajectories for similarity scoring.",
    storedSettings: "Model settings — endpoint, model name, optional API key.",
    storedNever: "No video frames, images, or audio are stored or uploaded.",
    paths: "Paths on the server",
    exportTitle: "Export",
    exportCsv: "Download CSV",
    exportJson: "Download JSON",
    importTitle: "Import",
    importBody: "Import a CSV in the same shape as the export. Duplicate rows are skipped.",
    chooseCsv: "Choose CSV",
    importResult: "{added} added · {skipped} skipped",
    dangerous: "Delete all training data",
    dangerousBody:
      "This wipes the workout log, golden references, and remembered profile facts on this machine. Export first if you want a copy.",
    deleteOpen: "Delete everything",
    deleteType: "Type DELETE to confirm",
    deleteWord: "DELETE",
    deleteConfirm: "Delete permanently",
    deleting: "Deleting…",
    deleted: "Training data deleted.",
    cancel: "Cancel",
    thresholds: "Tracked exercises",
    thresholdsBody: "Read-only thresholds used by the rep counter. Edit them in coach_specs.json, not here.",
    signal: "Signal",
    start: "Start below",
    bottom: "Bottom below",
    lockout: "Lockout above",
    minUp: "Min concentric",
    camera: "Camera hint",
    promptVersion: "Prompt version",
    fingerprint: "Prompt fingerprint",
    privacy: "Privacy",
  },
  ar: {
    eyebrow: "إعدادات محلية أولاً · لا شيء يغادر جهازك دون طلبك",
    title: "الإعدادات",
    subtitle:
      "المظهر والإرشادات الصوتية والنموذج اللغوي المحلي وبياناتك. تدفقات الكاميرا والميكروفون لا تُرفَع أبداً.",
    appearance: "المظهر واللغة",
    language: "اللغة",
    theme: "السمة",
    system: "النظام",
    dark: "داكن",
    light: "فاتح",
    glass: "شدة الزجاج",
    glassHint: "القيمة 0 تعطّل الضبابية الخلفية تماماً وتستخدم الخلفية الصلبة.",
    units: "الوحدات",
    metric: "متري (كجم)",
    imperial: "إنجليزي (رطل)",
    coaching: "سلوك التدريب",
    voice: "الإرشادات المنطوقة",
    voiceHint: "يستخدم تخليق الكلام في المتصفح. لا يخرج صوت من الجهاز.",
    cues: "إظهار التنبيهات على الشاشة",
    demo: "معاينة بيانات تجريبية",
    demoHint: "تستخدم الرسوم ولوحة التحليلات الجلسات التجريبية بدلاً من سجلك.",
    voicePick: "الصوت",
    defaultVoice: "الافتراضي في المتصفح",
    llm: "النموذج اللغوي المحلي",
    llmBody:
      "يعمل المدرب على نقطة نهاية متوافقة مع OpenAI — عادة Ollama على هذا الجهاز. اترك مفتاح API فارغاً للنماذج المحلية، وضعه لمزود بعيد.",
    baseUrl: "عنوان القاعدة",
    model: "النموذج",
    apiKey: "مفتاح API",
    keySaved: "يوجد مفتاح محفوظ. اتركه فارغاً للإبقاء عليه.",
    keyMissing: "لا يوجد مفتاح محفوظ.",
    saveLlm: "حفظ إعدادات النموذج",
    saving: "جارٍ الحفظ…",
    saved: "تم الحفظ",
    test: "اختبار الاتصال",
    testing: "جارٍ الاختبار…",
    doctorOk: "نقطة النهاية متاحة والنموذج موجود.",
    doctorFail: "فشل فحص نقطة النهاية.",
    backend: "الخادم",
    modelPresent: "النموذج موجود",
    ping: "زمن الاستجابة",
    coldLoad: "تحميل بارد",
    models: "النماذج على الخادم",
    remote: "مضيف بعيد",
    remoteWarn: "هذه النقطة ليست localhost. ستُرسَل الموجهات وسياق المحادثة إلى ذلك المضيف.",
    access: "الوصول",
    localMode: "وضع محلي — لا حاجة لتسجيل الدخول.",
    authMode: "تسجيل الدخول مطلوب",
    providers: "المزودون",
    user: "مسجل باسم",
    data: "البيانات والتخزين",
    stored: "ما يُخزَّن",
    storedLog: "workout_log.json — ملخصات المجموعات المنتهية فقط.",
    storedProfile: "قاعدة الملف الشخصي — الحقائق التي طلبت من المدرب تذكّرها.",
    storedRefs: "التكرارات المرجعية — مسارات زوايا رقمية لقياس التشابه.",
    storedSettings: "إعدادات النموذج — النقطة واسم النموذج ومفتاح API اختياري.",
    storedNever: "لا تُخزَّن إطارات فيديو أو صور أو صوت ولا تُرفَع.",
    paths: "المسارات على الخادم",
    exportTitle: "التصدير",
    exportCsv: "تنزيل CSV",
    exportJson: "تنزيل JSON",
    importTitle: "الاستيراد",
    importBody: "استورد CSV بنفس شكل التصدير. الصفوف المكررة تُتجاهل.",
    chooseCsv: "اختر CSV",
    importResult: "{added} أُضيفت · {skipped} تُخطّيت",
    dangerous: "حذف كل بيانات التدريب",
    dangerousBody:
      "يمسح سجل التمارين والمراجع المرجعية وحقائق الملف الشخصي على هذا الجهاز. صدّر نسخة أولاً إن أردت الاحتفاظ بها.",
    deleteOpen: "احذف كل شيء",
    deleteType: "اكتب DELETE للتأكيد",
    deleteWord: "DELETE",
    deleteConfirm: "حذف نهائي",
    deleting: "جارٍ الحذف…",
    deleted: "تم حذف بيانات التدريب.",
    cancel: "إلغاء",
    thresholds: "التمارين المتتبعة",
    thresholdsBody: "حدود للقراءة فقط يستخدمها عدّاد التكرار. عدّلها في coach_specs.json لا هنا.",
    signal: "الإشارة",
    start: "البداية أقل من",
    bottom: "القاع أقل من",
    lockout: "القفل أعلى من",
    minUp: "أدنى زمن صعود",
    camera: "تلميح الكاميرا",
    promptVersion: "إصدار الموجه",
    fingerprint: "بصمة الموجه",
    privacy: "الخصوصية",
  },
};

export default function Settings() {
  const c = useCopy(COPY.en, COPY.ar);
  const prefs = usePreferences();
  const settings = useSettings();
  const auth = useAuthStatus();
  const saveLlm = useSaveLlm();
  const doctor = useDoctor();
  const importCsv = useImportCsv();
  const deleteData = useDeleteData();

  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const hydrated = useRef(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const importRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (hydrated.current || !settings.data) return;
    hydrated.current = true;
    setBaseUrl(settings.data.llm.base_url);
    setModel(settings.data.llm.model);
  }, [settings.data]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);

  const llm = settings.data?.llm;
  const canSave = baseUrl.trim().length > 0 && model.trim().length > 0 && !saveLlm.isPending;

  const saveModel = () => {
    if (!canSave) return;
    saveLlm.mutate(
      {
        base_url: baseUrl.trim(),
        model: model.trim(),
        ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
      },
      {
        onSuccess: () => {
          setApiKey("");
          doctor.reset();
        },
      },
    );
  };

  const specs = Object.entries(settings.data?.exercises ?? {});

  return (
    <div className="max-w-[1150px] mx-auto px-4 md:px-6 py-6">
      <PageHeader eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} />

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <div className="space-y-4">
          <SectionCard title={c.appearance}>
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1.5">
                  <Languages className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.language}
                </span>
                <Segmented
                  label={c.language}
                  value={prefs.lang}
                  onChange={(v) => prefs.setLang(v)}
                  options={[
                    { value: "en", label: "English" },
                    { value: "ar", label: "العربية" },
                  ]}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.theme}
                </span>
                <Segmented
                  label={c.theme}
                  value={prefs.theme}
                  onChange={(v) => prefs.setTheme(v)}
                  options={[
                    { value: "system", label: c.system },
                    { value: "dark", label: c.dark },
                    { value: "light", label: c.light },
                  ]}
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs text-[var(--text-muted)]">{c.glass}</span>
                  <span className="text-[11px] font-mono-num text-[var(--text-dim)]">{prefs.glassIntensity.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={prefs.glassIntensity}
                  onChange={(e) => prefs.setGlassIntensity(Number(e.target.value))}
                  className="w-full accent-[var(--accent-green)]"
                  aria-label={c.glass}
                />
                <p className="text-[10px] text-[var(--text-dim)] mt-1">{c.glassHint}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">{c.units}</span>
                <Segmented
                  label={c.units}
                  value={prefs.units}
                  onChange={(v) => prefs.setUnits(v)}
                  options={[
                    { value: "metric", label: c.metric },
                    { value: "imperial", label: c.imperial },
                  ]}
                />
              </div>
            </div>
          </SectionCard>

          <SectionCard title={c.coaching}>
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm">{c.voice}</div>
                  <p className="text-[11px] text-[var(--text-dim)] mt-0.5">{c.voiceHint}</p>
                </div>
                <Toggle checked={prefs.voiceEnabled} onChange={prefs.setVoiceEnabled} label={c.voice} />
              </div>
              {prefs.voiceEnabled && (
                <Field label={c.voicePick}>
                  <select className={inputCls} value={prefs.voiceUri} onChange={(e) => prefs.setVoiceUri(e.target.value)}>
                    <option value="">{c.defaultVoice}</option>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm">{c.cues}</span>
                <Toggle checked={prefs.cuesEnabled} onChange={prefs.setCuesEnabled} label={c.cues} />
              </div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm">{c.demo}</div>
                  <p className="text-[11px] text-[var(--text-dim)] mt-0.5">{c.demoHint}</p>
                </div>
                <Toggle checked={prefs.demoMode} onChange={prefs.setDemoMode} label={c.demo} />
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title={c.llm}
            subtitle={c.llmBody}
            actions={llm?.remote_host ? <Chip tone="warn">{c.remote}</Chip> : <Chip tone="good">{c.localMode}</Chip>}
          >
            <div className="space-y-3">
              <Field label={c.baseUrl}>
                <input
                  className={`${inputCls} font-mono text-xs`}
                  value={baseUrl}
                  placeholder="http://127.0.0.1:11434/v1"
                  onChange={(e) => setBaseUrl(e.target.value)}
                />
              </Field>
              <Field label={c.model}>
                <input
                  className={`${inputCls} font-mono text-xs`}
                  value={model}
                  placeholder="qwen2.5:7b"
                  onChange={(e) => setModel(e.target.value)}
                />
              </Field>
              <Field label={c.apiKey} hint={llm?.has_custom_api_key ? c.keySaved : c.keyMissing}>
                <input
                  type="password"
                  className={`${inputCls} font-mono text-xs`}
                  value={apiKey}
                  autoComplete="new-password"
                  placeholder={llm?.has_custom_api_key ? "••••••" : "not set"}
                  onChange={(e) => setApiKey(e.target.value)}
                />
              </Field>
              {llm?.remote_host && (
                <p className="text-[11px] text-[var(--accent-amber)] flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {c.remoteWarn}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="glass-btn px-3 py-1.5 text-xs" onClick={saveModel} disabled={!canSave}>
                  {saveLlm.isPending ? c.saving : c.saveLlm}
                </button>
                <button
                  type="button"
                  className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                  onClick={() => doctor.mutate()}
                  disabled={doctor.isPending}
                >
                  <FlaskConical className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {doctor.isPending ? c.testing : c.test}
                </button>
                {saveLlm.isSuccess && <Chip tone="good">{c.saved}</Chip>}
                {saveLlm.isError && (
                  <span className="text-[11px] text-[var(--accent-red)] break-words">
                    {saveLlm.error instanceof Error ? saveLlm.error.message : String(saveLlm.error)}
                  </span>
                )}
              </div>

              {doctor.data && (
                <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] p-3 text-[11px] space-y-1">
                  <div className="flex items-center gap-2">
                    <Chip tone={doctor.data.ok ? "good" : "bad"}>{doctor.data.ok ? c.doctorOk : c.doctorFail}</Chip>
                    <span className="font-mono text-[10px] text-[var(--text-dim)]">{doctor.data.model}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[var(--text-muted)]">
                    <span>{c.backend}</span>
                    <span className="font-mono-num">{doctor.data.backend_up ? "up" : "down"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[var(--text-muted)]">
                    <span>{c.modelPresent}</span>
                    <span className="font-mono-num">{doctor.data.model_present ? "yes" : "no"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[var(--text-muted)]">
                    <span>{c.ping}</span>
                    <span className="font-mono-num">
                      {doctor.data.ping_s !== null ? `${doctor.data.ping_s.toFixed(2)}s` : "—"}
                      {doctor.data.cold_load ? ` · ${c.coldLoad}` : ""}
                    </span>
                  </div>
                  {doctor.data.models.length > 0 && (
                    <div className="text-[10px] text-[var(--text-dim)] break-words">
                      {c.models}: {doctor.data.models.join(", ")}
                    </div>
                  )}
                  {doctor.data.error && <p className="text-[var(--accent-red)] break-words">{doctor.data.error}</p>}
                  <div className="text-[10px] text-[var(--text-dim)] font-mono break-all pt-1">
                    {c.promptVersion}: {doctor.data.prompt_version} · {c.fingerprint}: {doctor.data.prompt_fingerprint.slice(0, 16)}…
                  </div>
                </div>
              )}
            </div>
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title={c.access}>
            {auth.isLoading ? (
              <div className="h-12 rounded-lg bg-[var(--surface-control)] animate-pulse" />
            ) : auth.isError ? (
              <p className="text-xs text-[var(--text-muted)]">{String(auth.error)}</p>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="flex items-center gap-2">
                  <UserRound className="w-4 h-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                  <Chip tone={auth.data?.auth_required ? "info" : "good"}>
                    {auth.data?.auth_required ? c.authMode : c.localMode}
                  </Chip>
                  <span className="text-[10px] text-[var(--text-dim)] font-mono">{auth.data?.mode}</span>
                </div>
                {auth.data?.user?.name && (
                  <p className="text-[var(--text-muted)]">
                    {c.user} {auth.data.user.name}
                    {auth.data.user.email ? ` (${auth.data.user.email})` : ""}
                  </p>
                )}
                {auth.data?.providers?.length ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[var(--text-dim)]">{c.providers}:</span>
                    {auth.data.providers.map((p) => (
                      <Chip key={p.name}>{p.label}</Chip>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </SectionCard>

          <SectionCard title={c.data} subtitle={c.stored}>
            <ul className="text-[11px] text-[var(--text-muted)] space-y-1 list-disc ps-4">
              <li>{c.storedLog}</li>
              <li>{c.storedProfile}</li>
              <li>{c.storedRefs}</li>
              <li>{c.storedSettings}</li>
              <li className="text-[var(--accent-green)]">{c.storedNever}</li>
            </ul>

            <div className="mt-3">
              <div className="text-[10px] uppercase tracking-wide text-[var(--text-dim)] mb-1 inline-flex items-center gap-1.5">
                <HardDrive className="w-3 h-3" strokeWidth={1.75} /> {c.paths}
              </div>
              <div className="rounded-lg border border-[var(--glass-border)] bg-[var(--surface-control)] p-2 space-y-1">
                {Object.entries(settings.data?.storage ?? {}).map(([k, v]) => (
                  <div key={k} className="text-[10px] flex items-start justify-between gap-2">
                    <span className="text-[var(--text-dim)] shrink-0">{k}</span>
                    <span className="font-mono break-all text-end">{v}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <div className="text-[10px] uppercase tracking-wide text-[var(--text-dim)]">{c.exportTitle}</div>
              <div className="flex flex-wrap gap-2">
                <a href="/api/export.csv" download className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.exportCsv}
                </a>
                <a href="/api/export.json" download className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.exportJson}
                </a>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <div className="text-[10px] uppercase tracking-wide text-[var(--text-dim)]">{c.importTitle}</div>
              <p className="text-[11px] text-[var(--text-dim)]">{c.importBody}</p>
              <input
                ref={importRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) importCsv.mutate(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                onClick={() => importRef.current?.click()}
                disabled={importCsv.isPending}
              >
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.chooseCsv}
              </button>
              {importCsv.isSuccess && (
                <p className="text-[11px] text-[var(--accent-green)] font-mono-num">
                  {c.importResult.replace("{added}", String(importCsv.data.added)).replace("{skipped}", String(importCsv.data.skipped))}
                </p>
              )}
              {importCsv.isError && (
                <p className="text-[11px] text-[var(--accent-red)] break-words">
                  {importCsv.error instanceof Error ? importCsv.error.message : String(importCsv.error)}
                </p>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-[var(--glass-border)]">
              <button
                type="button"
                className="px-3 py-1.5 text-xs rounded-xl border border-[var(--accent-red)]/40 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 inline-flex items-center gap-1.5"
                onClick={() => {
                  setDeleteText("");
                  setDeleteOpen(true);
                }}
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.dangerous}
              </button>
              <p className="text-[11px] text-[var(--text-dim)] mt-2">{c.dangerousBody}</p>
              {deleteData.isSuccess && <p className="text-[11px] text-[var(--accent-green)] mt-1">{c.deleted}</p>}
            </div>
          </SectionCard>

          <SectionCard title={c.thresholds} subtitle={c.thresholdsBody}>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-[var(--text-dim)]">
                    <th className="text-start font-medium py-1 pe-2">Exercise</th>
                    <th className="text-start font-medium py-1 pe-2">{c.signal}</th>
                    <th className="text-end font-medium py-1 pe-2">{c.start}</th>
                    <th className="text-end font-medium py-1 pe-2">{c.bottom}</th>
                    <th className="text-end font-medium py-1 pe-2">{c.lockout}</th>
                    <th className="text-end font-medium py-1">{c.minUp}</th>
                  </tr>
                </thead>
                <tbody>
                  {specs.map(([key, s]) => (
                    <tr key={key} className="border-t border-[var(--glass-border)]">
                      <td className="py-1 pe-2">{prefs.formatExercise(key)}</td>
                      <td className="py-1 pe-2 font-mono text-[10px]">{s.signal}{s.mode === "hold" ? " · hold" : ""}</td>
                      <td className="py-1 pe-2 text-end font-mono-num">{s.start_below}°</td>
                      <td className="py-1 pe-2 text-end font-mono-num">{s.bottom_below}°</td>
                      <td className="py-1 pe-2 text-end font-mono-num">{s.lockout_above}°</td>
                      <td className="py-1 text-end font-mono-num">{s.min_concentric_s}s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard title={c.privacy}>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-green)] mt-0.5 shrink-0" strokeWidth={1.75} />
              {c.storedNever}
            </p>
            <p className="text-[11px] text-[var(--text-dim)] leading-relaxed mt-2 flex items-start gap-2">
              <Mic2 className="w-3.5 h-3.5 mt-0.5 shrink-0" strokeWidth={1.75} />
              {c.voiceHint}
            </p>
          </SectionCard>
        </div>
      </div>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title={c.dangerous}>
        <div className="space-y-3">
          <p className="text-sm text-[var(--text-muted)]">{c.dangerousBody}</p>
          <Field label={c.deleteType}>
            <input className={inputCls} value={deleteText} onChange={(e) => setDeleteText(e.target.value)} autoFocus />
          </Field>
          {deleteData.isError && (
            <p className="text-[11px] text-[var(--accent-red)] break-words">
              {deleteData.error instanceof Error ? deleteData.error.message : String(deleteData.error)}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="glass-btn px-3 py-1.5 text-xs" onClick={() => setDeleteOpen(false)}>
              {c.cancel}
            </button>
            <button
              type="button"
              className="px-3 py-1.5 text-xs rounded-xl border border-[var(--accent-red)] bg-[var(--accent-red)]/15 text-[var(--accent-red)] disabled:opacity-40"
              disabled={deleteText.trim().toUpperCase() !== c.deleteWord || deleteData.isPending}
              onClick={() =>
                deleteData.mutate(undefined, {
                  onSuccess: () => setDeleteOpen(false),
                })
              }
            >
              {deleteData.isPending ? c.deleting : c.deleteConfirm}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
