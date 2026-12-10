import { useMemo, useState } from "react";
import { CalendarDays, CalendarPlus, ExternalLink, ShieldCheck } from "lucide-react";
import { PageHeader, SectionCard, Chip, ErrorPanel, Field, inputCls } from "../components/ui";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";
import { useBookSession, useCalendarWeek } from "../api/hooks";

const COPY = {
  en: {
    eyebrow: "Read your week · book a session with confirmation",
    title: "Calendar",
    subtitle:
      "The coach reads your upcoming week when you ask about scheduling. Nothing is written to your calendar without your explicit approval.",
    connected: "Connected",
    notConnected: "Not connected",
    credentials: "Credentials file",
    present: "found",
    missing: "missing",
    agenda: "Your week",
    agendaEmpty: "Nothing scheduled in the next seven days.",
    events: "Events",
    noEvents: "No events returned.",
    setup: "Connect Google Calendar",
    setupBody:
      "Calendar access is optional. Add a Google service-account credentials file to the project, then restart the server. Read access is enough for the coach to plan around your workouts.",
    setupHelp: "Setup help",
    book: "Book a session",
    bookBody: "The same booking runs through the coach chat with a confirmation step. This form is the direct version.",
    titleField: "Title",
    titlePlaceholder: "e.g. Lower body · squats",
    start: "Start",
    minutes: "Minutes",
    description: "Description (optional)",
    submit: "Book it",
    booking: "Booking…",
    booked: "Booked",
    bookFailed: "Booking failed",
    needsSetup: "Connect the calendar first to enable booking.",
    privacyTitle: "Privacy",
    privacy:
      "The calendar is read on the server when you open this page. Event details are only used to answer scheduling questions and are not stored in the workout log.",
    askCoach: "Ask the coach to plan around my week",
    days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    today: "Today",
    allDay: "All day",
  },
  ar: {
    eyebrow: "اقرأ أسبوعك · احجز جلسة بتأكيد",
    title: "التقويم",
    subtitle:
      "يقرأ المدرب أسبوعك القادم عند سؤالك عن المواعيد. لا يُكتب أي شيء في تقويمك دون موافقتك الصريحة.",
    connected: "متصل",
    notConnected: "غير متصل",
    credentials: "ملف بيانات الاعتماد",
    present: "موجود",
    missing: "غير موجود",
    agenda: "أسبوعك",
    agendaEmpty: "لا شيء مجدول في الأيام السبعة القادمة.",
    events: "الأحداث",
    noEvents: "لا توجد أحداث.",
    setup: "توصيل Google Calendar",
    setupBody:
      "الوصول للتقويم اختياري. أضف ملف بيانات اعتماد لحساب خدمة Google إلى المشروع ثم أعد تشغيل الخادم. صلاحية القراءة تكفي ليرتب المدرب تدريبك حول مواعيدك.",
    setupHelp: "مساعدة الإعداد",
    book: "احجز جلسة",
    bookBody: "نفس الحجز يتم عبر محادثة المدرب بخطوة تأكيد. هذا النموذج هو النسخة المباشرة.",
    titleField: "العنوان",
    titlePlaceholder: "مثال: الجزء السفلي · سكوات",
    start: "البداية",
    minutes: "الدقائق",
    description: "الوصف (اختياري)",
    submit: "احجز",
    booking: "جارٍ الحجز…",
    booked: "تم الحجز",
    bookFailed: "فشل الحجز",
    needsSetup: "وصّل التقويم أولاً لتفعيل الحجز.",
    privacyTitle: "الخصوصية",
    privacy:
      "يُقرأ التقويم على الخادم عند فتح الصفحة. تُستخدم تفاصيل الأحداث للإجابة عن أسئلة المواعيد فقط ولا تُخزَّن في سجل التمارين.",
    askCoach: "اطلب من المدرب ترتيب أسبوعي",
    days: ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
    today: "اليوم",
    allDay: "طوال اليوم",
  },
};

function localDateTime(iso: string, lang: "en" | "ar"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "ar" ? "ar" : "en", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function defaultStart(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(18, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function CalendarPage() {
  const c = useCopy(COPY.en, COPY.ar);
  const { lang } = usePreferences();
  const week = useCalendarWeek();
  const book = useBookSession();

  const [title, setTitle] = useState("");
  const [start, setStart] = useState(defaultStart);
  const [minutes, setMinutes] = useState(60);
  const [description, setDescription] = useState("");

  const events = week.data?.events ?? [];
  const configured = week.data?.configured ?? false;

  const sorted = useMemo(
    () =>
      events
        .slice()
        .sort((a, b) => String(a.start ?? "").localeCompare(String(b.start ?? ""))),
    [events],
  );

  const submit = () => {
    if (!configured || !title.trim()) return;
    book.mutate(
      {
        title: title.trim(),
        start,
        minutes,
        description: description.trim() || undefined,
      },
      {
        onSuccess: () => {
          setTitle("");
          setDescription("");
          void week.refetch();
        },
      },
    );
  };

  return (
    <div className="max-w-[1100px] mx-auto px-4 md:px-6 py-6">
      <PageHeader eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} />

      {week.isLoading ? (
        <div className="glass-base rounded-[22px] h-40 animate-pulse" />
      ) : week.isError ? (
        <ErrorPanel message={String(week.error)} onRetry={() => void week.refetch()} />
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
          <div className="space-y-4">
            <SectionCard
              title={c.agenda}
              actions={
                <div className="flex items-center gap-1.5">
                  <Chip tone={configured ? "good" : "warn"}>{configured ? c.connected : c.notConnected}</Chip>
                  <Chip tone={week.data?.credentials_present ? "info" : "default"}>
                    {c.credentials}: {week.data?.credentials_present ? c.present : c.missing}
                  </Chip>
                </div>
              }
            >
              {week.data?.error ? (
                <div className="text-xs text-[var(--accent-red)] rounded-lg border border-[var(--accent-red)]/30 bg-[var(--accent-red)]/10 p-2.5 break-words">
                  {week.data.error}
                </div>
              ) : null}

              {configured ? (
                sorted.length ? (
                  <ul className="space-y-1.5">
                    {sorted.map((ev, i) => {
                      const raw = ev.start ? String(ev.start) : "";
                      const allDay = raw.length === 10;
                      const day = raw ? localDateTime(raw, lang).split(",")[0] : "";
                      return (
                        <li
                          key={`${raw}-${i}`}
                          className="flex items-start gap-3 rounded-lg border border-[var(--glass-border)] bg-[var(--surface-control)] px-3 py-2"
                        >
                          <div className="text-[10px] uppercase tracking-wide text-[var(--text-dim)] w-14 shrink-0 pt-0.5">
                            {day || c.events}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm">{String(ev.title ?? ev.summary ?? "—")}</div>
                            <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                              {raw ? (allDay ? c.allDay : localDateTime(raw, lang)) : "—"}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">{c.noEvents}</p>
                )
              ) : (
                <p className="text-xs text-[var(--text-muted)]">{c.agendaEmpty}</p>
              )}

              {week.data?.agenda && (
                <div className="mt-3">
                  <div className="text-[10px] uppercase tracking-wide text-[var(--text-dim)] mb-1">{c.events}</div>
                  <pre className="text-[11px] whitespace-pre-wrap rounded-lg bg-[var(--surface-control)] border border-[var(--glass-border)] p-2.5 text-[var(--text-muted)]">
                    {week.data.agenda}
                  </pre>
                </div>
              )}

              <a
                href={`/chat?prompt=${encodeURIComponent(
                  lang === "ar"
                    ? "اقرأ أسبوعي واقترح أفضل أوقات التدريب."
                    : "Read my week and suggest the best training times.",
                )}`}
                className="glass-btn mt-3 px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
              >
                <CalendarDays className="w-3.5 h-3.5" strokeWidth={1.75} /> {c.askCoach}
              </a>
            </SectionCard>

            {!configured && (
              <SectionCard title={c.setup} subtitle={c.setupBody}>
                {week.data?.setup_help && (
                  <>
                    <div className="text-[11px] text-[var(--text-dim)] mb-1">{c.setupHelp}</div>
                    <pre className="text-[11px] whitespace-pre-wrap rounded-lg bg-[var(--surface-control)] border border-[var(--glass-border)] p-3 text-[var(--text-muted)] max-h-72 overflow-auto">
                      {week.data.setup_help}
                    </pre>
                  </>
                )}
              </SectionCard>
            )}

            <SectionCard title={c.privacyTitle}>
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-green)] mt-0.5 shrink-0" strokeWidth={1.75} />
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{c.privacy}</p>
              </div>
            </SectionCard>
          </div>

          <SectionCard title={c.book} subtitle={c.bookBody}>
            <div className="space-y-3">
              <Field label={c.titleField}>
                <input
                  className={inputCls}
                  value={title}
                  maxLength={120}
                  placeholder={c.titlePlaceholder}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Field>
              <Field label={c.start}>
                <input
                  type="datetime-local"
                  className={inputCls}
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label={c.minutes}>
                  <select
                    className={inputCls}
                    value={minutes}
                    onChange={(e) => setMinutes(Number(e.target.value))}
                  >
                    {[30, 45, 60, 90, 120].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label={c.description}>
                <textarea
                  className={`${inputCls} min-h-[76px]`}
                  value={description}
                  maxLength={500}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </Field>
              <button
                type="button"
                className="glass-btn w-full px-3 py-2 text-sm inline-flex items-center justify-center gap-1.5"
                onClick={submit}
                disabled={!configured || !title.trim() || book.isPending}
              >
                <CalendarPlus className="w-4 h-4" strokeWidth={1.75} />
                {book.isPending ? c.booking : c.submit}
              </button>
              {!configured && <p className="text-[11px] text-[var(--text-dim)]">{c.needsSetup}</p>}
              {book.isError && (
                <p className="text-[11px] text-[var(--accent-red)] break-words">
                  {c.bookFailed}: {book.error instanceof Error ? book.error.message : String(book.error)}
                </p>
              )}
              {book.isSuccess && (
                <p className="text-[11px] text-[var(--accent-green)] flex items-center gap-1.5">
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {c.booked}: {book.data.title} · {book.data.booked}
                </p>
              )}
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
