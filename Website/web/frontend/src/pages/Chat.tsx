import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { PageHeader, SectionCard, Chip, inputCls, EmptyState } from "../components/ui";
import { GlassCard } from "../components/GlassPrimitives";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";
import { confirmChat, streamChat, type StreamEvent } from "../api/sse";
import { useChatStatus } from "../api/hooks";
import { endConversation, useConversationProfile } from "../api/chatSession";
import type { ChatAction, ChatMessage, ChatSource } from "../lib/types";

const COPY = {
  en: {
    eyebrow: "Coach chat · local LLM",
    title: "Ask the coach",
    subtitle:
      "The coach reads your local workout log and knowledge base. Calendar and data-changing actions always ask before they run.",
    placeholder: "Ask about form, programming, or your last session…",
    send: "Send",
    stop: "Working…",
    sources: "Sources",
    offlineTitle: "The local LLM is offline",
    offlineBody: "The app is fine — the model server is not reachable. Nothing was lost.",
    offlineSteps: "To bring the coach back",
    openSettings: "Open LLM settings",
    approve: "Approve",
    decline: "Decline",
    confirmTitle: "The coach wants to do this",
    confirmNote: "Nothing runs until you approve.",
    actionsDone: "Actions run",
    error: "The coach could not answer",
    profile: "What the coach remembers",
    profileEmpty: "No facts saved yet. Use /remember or the form below.",
    category: "Category",
    key: "Key",
    value: "Value",
    remember: "Remember",
    saved: "Saved",
    profileHint: "Saved for this conversation only.",
    slash: "Slash commands",
    listening: "Listening…",
    micUnavailable: "Speech input is not available in this browser. Type instead.",
    conversing: "Conversation is kept in memory for this tab.",
    voiceReady: "Push to talk",
    clearChat: "New conversation",
    llmLocal: "Local endpoint",
    llmRemote: "Remote endpoint",
    transcribeReady: "Server transcription available",
    greeting:
      "I can review your logged sets, explain a fault, adjust a program, or check your week. What do you want to work on?",
    failurePrefix: "Request failed:",
  },
  ar: {
    eyebrow: "محادثة المدرب · نموذج محلي",
    title: "اسأل المدرب",
    subtitle:
      "يقرأ المدرب سجل تمارينك المحلي وقاعدة المعرفة. إجراءات التقويم وتغيير البيانات تطلب موافقتك دائماً قبل التنفيذ.",
    placeholder: "اسأل عن الأداء أو البرمجة أو جلستك الأخيرة…",
    send: "إرسال",
    stop: "جاري العمل…",
    sources: "المصادر",
    offlineTitle: "نموذج اللغة المحلي غير متاح",
    offlineBody: "التطبيق سليم — خادم النموذج غير قابل للوصول. لم يُفقد أي شيء.",
    offlineSteps: "لإعادة تشغيل المدرب",
    openSettings: "إعدادات النموذج",
    approve: "موافقة",
    decline: "رفض",
    confirmTitle: "يريد المدرب تنفيذ هذا",
    confirmNote: "لن يُنفَّذ شيء قبل موافقتك.",
    actionsDone: "إجراءات منفذة",
    error: "تعذر رد المدرب",
    profile: "ما يتذكره المدرب",
    profileEmpty: "لا حقائق محفوظة. استخدم /remember أو النموذج أدناه.",
    category: "الفئة",
    key: "المفتاح",
    value: "القيمة",
    remember: "تذكّر",
    saved: "تم الحفظ",
    profileHint: "تُحفظ لهذه المحادثة فقط.",
    slash: "أوامر سريعة",
    listening: "جاري الاستماع…",
    micUnavailable: "الإدخال الصوتي غير متاح في هذا المتصفح. اكتب بدلاً منه.",
    conversing: "المحادثة محفوظة في الذاكرة لهذه النافذة.",
    voiceReady: "اضغط للتحدث",
    clearChat: "محادثة جديدة",
    llmLocal: "نقطة محلية",
    llmRemote: "نقطة بعيدة",
    transcribeReady: "تفريغ صوتي من الخادم متاح",
    greeting:
      "أستطيع مراجعة مجموعاتك المسجلة، شرح خطأ، تعديل برنامج، أو فحص أسبوعك. بماذا نبدأ؟",
    failurePrefix: "فشل الطلب:",
  },
};

type UiMessage = ChatMessage & { id: string; streaming?: boolean };

interface Pending {
  action: ChatAction;
  description: string;
  prompt: string;
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function ChatPage() {
  const c = useCopy(COPY.en, COPY.ar);
  const { t, lang } = usePreferences();
  const location = useLocation();
  const navigate = useNavigate();
  const chatStatus = useChatStatus();
  const conversationRef = useRef<string | null>(null);
  const generation = useRef(0);
  const profile = useConversationProfile(conversationRef, generation);

  const [messages, setMessages] = useState<UiMessage[]>([
    { id: newId(), role: "assistant", text: c.greeting },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [listening, setListening] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [factCategory, setFactCategory] = useState(profile.data?.categories[0] ?? "preferences");
  const [factKey, setFactKey] = useState("");
  const [factValue, setFactValue] = useState("");
  const [factSaved, setFactSaved] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const autoSentRef = useRef(false);
  const recognitionRef = useRef<{ stop: () => void; start: () => void } | null>(null);

  const endCurrentConversation = useCallback(() => {
    generation.current++;
    endConversation(conversationRef.current);
    conversationRef.current = null;
  }, []);
  const acceptProfile = profile.accept;
  const resetConversation = useCallback(() => {
    endCurrentConversation();
    setMessages([{ id: newId(), role: "assistant", text: c.greeting }]);
    setInput("");
    setPending(null);
    setBusy(false);
    setFactKey("");
    setFactValue("");
    setFactSaved(false);
    acceptProfile(null);
  }, [acceptProfile, c.greeting, endCurrentConversation]);
  const resetRef = useRef(resetConversation);
  resetRef.current = resetConversation;

  useEffect(() => {
    const reset = () => resetRef.current();
    const background = () => {
      if (document.hidden && /Android/i.test(navigator.userAgent)) reset();
    };
    window.addEventListener("pagehide", reset);
    document.addEventListener("visibilitychange", background);
    return () => {
      window.removeEventListener("pagehide", reset);
      document.removeEventListener("visibilitychange", background);
      endCurrentConversation();
    };
  }, [endCurrentConversation]);

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, pending]);

  useEffect(() => {
    setMessages((prev) =>
      prev.length === 1 && prev[0].role === "assistant"
        ? [{ ...prev[0], text: c.greeting }]
        : prev,
    );
  }, [c.greeting]);

  useEffect(() => {
    if (profile.data?.categories.length && !profile.data.categories.includes(factCategory)) {
      setFactCategory(profile.data.categories[0]);
    }
  }, [profile.data, factCategory]);

  const applyEvent = useCallback(
    (ev: StreamEvent, asstId: string) => {
      if (ev.event === "token") {
        const delta = String(ev.data.delta ?? "");
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, text: m.text + delta } : m)),
        );
      } else if (ev.event === "sources") {
        const sources = (ev.data.sources as ChatSource[] | undefined) ?? [];
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, sources } : m)),
        );
      } else if (ev.event === "action") {
        const action = ev.data.action as ChatAction | undefined;
        const ack = String(ev.data.ack ?? "");
        const applied = Boolean(ev.data.applied);
        if (action) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === asstId
                ? { ...m, actions: [...(m.actions ?? []), { action, ack, applied }] }
                : m,
            ),
          );
        }
      } else if (ev.event === "confirmation_required") {
        setPending({
          action: (ev.data.action as ChatAction) ?? { do: "unknown" },
          description: String(ev.data.description ?? ""),
          prompt: String(ev.data.prompt ?? ""),
        });
      } else if (ev.event === "offline") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === asstId
              ? {
                  ...m,
                  streaming: false,
                  offline: {
                    message: String(ev.data.message ?? c.offlineTitle),
                    detail: String(ev.data.detail ?? ""),
                    model: String(ev.data.model ?? ""),
                    base_url: String(ev.data.base_url ?? ""),
                    steps: (ev.data.steps as string[] | undefined) ?? [],
                  },
                }
              : m,
          ),
        );
      } else if (ev.event === "done") {
        const clean = String(ev.data.clean_text ?? "");
        const convId = ev.data.conversation_id;
        if (typeof convId === "string" && convId) {
          conversationRef.current = convId;
          const facts = Array.isArray(ev.data.profile_facts) ? ev.data.profile_facts : [];
          acceptProfile({ facts, categories: ["identity", "body", "goals", "injuries", "equipment", "schedule", "nutrition", "preferences"] });
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === asstId
              ? { ...m, streaming: false, text: clean || m.text }
              : m,
          ),
        );
      }
    },
    [acceptProfile, c.offlineTitle],
  );

  const failMessage = useCallback(
    (asstId: string, err: unknown) => {
      const detail = err instanceof Error ? err.message : String(err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === asstId
            ? { ...m, streaming: false, error: `${c.failurePrefix} ${detail}` }
            : m,
        ),
      );
    },
    [c.failurePrefix],
  );

  const appendAssistant = useCallback((): string => {
    const id = newId();
    setMessages((prev) => [...prev, { id, role: "assistant", text: "", streaming: true }]);
    return id;
  }, []);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || busy) return;
      setInput("");
      setPending(null);
      setBusy(true);
      setMessages((prev) => [...prev, { id: newId(), role: "user", text }]);
      const asstId = appendAssistant();
      const version = generation.current;
      try {
        await streamChat(text, conversationRef.current, (ev) => {
          if (generation.current === version) applyEvent(ev, asstId);
        }, null, (id) => {
          if (generation.current !== version) endConversation(id);
          else if (id) conversationRef.current = id;
        });
        if (generation.current !== version) return;
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, streaming: false } : m)),
        );
      } catch (err) {
        if (generation.current === version) failMessage(asstId, err);
      } finally {
        if (generation.current === version) setBusy(false);
      }
    },
    [appendAssistant, applyEvent, busy, failMessage],
  );

  useEffect(() => {
    const state = location.state as { prompt?: string } | null;
    if (!state?.prompt || autoSentRef.current) return;
    autoSentRef.current = true;
    void send(state.prompt);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate, send]);

  const respond = useCallback(
    async (approved: boolean) => {
      if (!pending || !conversationRef.current || busy) return;
      setPending(null);
      setBusy(true);
      const asstId = appendAssistant();
      const version = generation.current;
      try {
        await confirmChat(conversationRef.current, approved, (ev) => {
          if (generation.current === version) applyEvent(ev, asstId);
        });
        if (generation.current !== version) return;
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, streaming: false } : m)),
        );
      } catch (err) {
        if (generation.current === version) failMessage(asstId, err);
      } finally {
        if (generation.current === version) setBusy(false);
      }
    },
    [appendAssistant, applyEvent, busy, failMessage, pending],
  );

  const toggleMic = useCallback(() => {
    type SpeechWindow = Window & {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    interface SpeechRecognitionLike {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    }
    const w = window as SpeechWindow;
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new Ctor();
    rec.lang = lang === "ar" ? "ar-EG" : "en-US";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      let text = "";
      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i][0]?.transcript ?? "";
      }
      setInput((prev) => (prev ? `${prev} ${text}` : text));
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }, [lang, listening]);

  useEffect(() => {
    return () => recognitionRef.current?.stop();
  }, []);

  const speechSupported =
    typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

  const slash = (cmd: string) => {
    if (cmd === "/profile") {
      setPanelOpen(true);
    }
    setInput(cmd);
  };

  const saveFact = async () => {
    if (!factKey.trim() || !factValue.trim()) return;
    if (!await profile.update("POST", { category: factCategory, key: factKey.trim(), value: factValue.trim() })) return;
    setFactKey("");
    setFactValue("");
    setFactSaved(true);
    window.setTimeout(() => setFactSaved(false), 2000);
  };

  const llm = chatStatus.data?.llm;

  return (
    <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-6">
      <PageHeader
        eyebrow={c.eyebrow}
        title={c.title}
        subtitle={c.subtitle}
        actions={
          <>
            {llm && (
              <Chip tone={llm.remote_host ? "warn" : "info"} title={`${llm.base_url} · prompt ${llm.prompt_version}`}>
                <Bot className="w-3 h-3" /> {llm.model} · {llm.remote_host ? c.llmRemote : c.llmLocal}
              </Chip>
            )}
            <button type="button" onClick={() => setPanelOpen((v) => !v)} className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5" aria-pressed={panelOpen}>
              <UserRound className="w-4 h-4" strokeWidth={1.75} /> {c.profile}
            </button>
            <Link to="/settings" className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
              <Settings className="w-4 h-4" strokeWidth={1.75} /> {c.openSettings}
            </Link>
          </>
        }
      />

      <div className={`grid gap-4 items-start ${panelOpen ? "lg:grid-cols-[minmax(0,1fr)_340px]" : "grid-cols-1"}`}>
        <GlassCard className="flex flex-col min-h-[70vh]" elevation="raised">
          <div className="flex-1 overflow-y-auto p-4 space-y-3" aria-live="polite">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`msg-in max-w-[85%] rounded-2xl px-3.5 py-2.5 ${
                    m.role === "user"
                      ? "bg-[var(--accent-blue)]/15 border border-[var(--accent-blue)]/30 text-[var(--text-primary)]"
                      : "bg-[var(--surface-control)] border border-[var(--glass-border)]"
                  }`}
                >
                  {m.role === "assistant" && (
                    <div className="text-[10px] uppercase tracking-[0.14em] text-[var(--text-dim)] mb-1 flex items-center gap-1">
                      <Bot className="w-3 h-3" /> Coach
                    </div>
                  )}
                  {m.text ? (
                    <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">{m.text}</div>
                  ) : m.streaming ? (
                    <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> {c.stop}
                    </div>
                  ) : null}
                  {m.streaming && m.text && (
                    <span className="inline-block w-1.5 h-3.5 bg-[var(--accent-green)] align-middle ms-0.5 animate-pulse" />
                  )}

                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-[var(--glass-border)]">
                      <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1">{c.sources}</div>
                      <div className="flex flex-wrap gap-1">
                        {m.sources.map((s) => (
                          <Link
                            key={`${s.kind}-${s.id}-${s.title}`}
                            to={`/learn?q=${encodeURIComponent(s.title)}`}
                            title={s.snippet ?? s.topic ?? s.title}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--glass-border)] bg-[var(--surface-control)] px-2 py-0.5 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            {s.title}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {m.actions && m.actions.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-[var(--glass-border)] space-y-1">
                      <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)]">{c.actionsDone}</div>
                      {m.actions.map((a, idx) => (
                        <div key={idx} className="text-[11px] flex items-center gap-1.5 text-[var(--accent-green)]">
                          <CheckCircle2 className="w-3 h-3" /> {a.ack || a.action.do}
                        </div>
                      ))}
                    </div>
                  )}

                  {m.offline && (
                    <div className="mt-2 rounded-xl border border-[var(--accent-amber)]/35 bg-[var(--accent-amber)]/10 p-2.5">
                      <div className="text-xs font-medium flex items-center gap-1.5 text-[var(--accent-amber)]">
                        <AlertTriangle className="w-3.5 h-3.5" /> {c.offlineTitle}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-1">{c.offlineBody}</p>
                      {m.offline.steps.length > 0 && (
                        <>
                          <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)] mt-2">{c.offlineSteps}</div>
                          <ol className="mt-1 space-y-0.5">
                            {m.offline.steps.map((s) => (
                              <li key={s} className="text-[11px] font-mono text-[var(--text-muted)]">
                                {s}
                              </li>
                            ))}
                          </ol>
                        </>
                      )}
                      <div className="text-[10px] text-[var(--text-dim)] mt-1 font-mono">
                        {m.offline.model} @ {m.offline.base_url}
                      </div>
                    </div>
                  )}

                  {m.error && (
                    <div className="mt-2 text-[11px] text-[var(--accent-red)] flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {m.error}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {pending && (
              <div className="rounded-2xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 p-3">
                <div className="text-xs font-medium flex items-center gap-1.5 text-[var(--accent-amber)]">
                  <ShieldCheck className="w-4 h-4" /> {c.confirmTitle}
                </div>
                <p className="text-sm mt-1">{pending.description}</p>
                {pending.prompt && <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{pending.prompt}</p>}
                <p className="text-[10px] text-[var(--text-dim)] mt-1">{c.confirmNote}</p>
                <div className="flex gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => void respond(true)}
                    disabled={busy}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/15 text-[var(--accent-green)] hover:bg-[var(--accent-green)]/20 disabled:opacity-40"
                  >
                    {c.approve}
                  </button>
                  <button type="button" onClick={() => void respond(false)} disabled={busy} className="glass-btn px-3 py-1.5 text-xs disabled:opacity-40">
                    {c.decline}
                  </button>
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          <div className="border-t border-[var(--glass-border)] p-3">
            <div className="flex flex-wrap gap-1.5 mb-2">
              <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)] py-1">{c.slash}</span>
              {["/profile", "/remember body weight 80 kg", "/plates 100", "/calendar"].map((cmd) => (
                <button key={cmd} type="button" onClick={() => slash(cmd)} className="lift glass-btn px-2 py-0.5 text-[11px] font-mono">
                  {cmd}
                </button>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
                rows={2}
                placeholder={c.placeholder}
                className={`${inputCls} min-h-[46px] resize-none`}
                aria-label={c.placeholder}
              />
              <button
                type="button"
                onClick={toggleMic}
                disabled={!speechSupported}
                title={speechSupported ? c.voiceReady : c.micUnavailable}
                aria-pressed={listening}
                className={`glass-btn p-2.5 shrink-0 ${listening ? "text-[var(--accent-red)]" : ""}`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => void send(input)}
                disabled={busy || !input.trim()}
                className="px-3.5 py-2.5 rounded-xl text-xs font-semibold border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/15 text-[var(--accent-green)] hover:bg-[var(--accent-green)]/20 disabled:opacity-40 inline-flex items-center gap-1.5 shrink-0"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {busy ? c.stop : c.send}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[10px] text-[var(--text-dim)]">
              <span>{c.conversing}</span>
              {speechSupported ? (
                <span>{listening ? c.listening : c.voiceReady}</span>
              ) : chatStatus.data?.voice_transcribe_available ? (
                <span>{c.transcribeReady}</span>
              ) : (
                <span>{c.micUnavailable}</span>
              )}
            </div>
          </div>
        </GlassCard>

        {panelOpen && (
          <div className="space-y-4">
            <SectionCard
              title={c.profile}
              subtitle={c.profileHint}
              actions={
                <button type="button" onClick={() => setPanelOpen(false)} className="glass-btn p-1.5" aria-label={t.common.close}>
                  <X className="w-3.5 h-3.5" />
                </button>
              }
            >
              {profile.error ? (
                <p className="text-xs text-[var(--accent-red)]">{String(profile.error)}</p>
              ) : (profile.data?.facts.length ?? 0) === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">{c.profileEmpty}</p>
              ) : (
                <ul className="space-y-1.5 stagger">
                  {profile.data?.facts.map((f) => (
                    <li key={`${f.category}-${f.key}`} className="flex items-start gap-2 rounded-lg border border-[var(--glass-border)] bg-[var(--surface-control)] px-2.5 py-1.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">{f.category}</div>
                        <div className="text-xs">
                          <span className="text-[var(--text-muted)]">{f.key}:</span> {f.value}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void profile.update("DELETE", undefined, f.key)}
                        className="text-[var(--text-dim)] hover:text-[var(--accent-red)] p-0.5"
                        aria-label={`Forget ${f.key}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-3 pt-3 border-t border-[var(--glass-border)] space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">{c.category}</span>
                    <select value={factCategory} onChange={(e) => setFactCategory(e.target.value)} className={inputCls}>
                      {(profile.data?.categories ?? ["preferences", "body", "goals", "injuries"]).map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">{c.key}</span>
                    <input value={factKey} onChange={(e) => setFactKey(e.target.value)} className={inputCls} maxLength={40} />
                  </label>
                </div>
                <label className="block">
                  <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">{c.value}</span>
                  <input value={factValue} onChange={(e) => setFactValue(e.target.value)} className={inputCls} maxLength={160} />
                </label>
                <button
                  type="button"
                  onClick={() => void saveFact()}
                  disabled={profile.isPending || !factKey.trim() || !factValue.trim()}
                  className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  {profile.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  {factSaved ? c.saved : c.remember}
                </button>
              </div>
            </SectionCard>

            <SectionCard title={c.offlineSteps}>
              <ol className="text-[11px] text-[var(--text-muted)] space-y-1 list-decimal list-inside">
                <li><code className="font-mono">ollama serve</code></li>
                <li><code className="font-mono">ollama pull {llm?.model ?? "llama3.1"}</code></li>
                <li>
                  <Link to="/settings" className="text-[var(--accent-blue)] hover:underline">
                    {c.openSettings}
                  </Link>
                </li>
              </ol>
            </SectionCard>

            <button
              type="button"
              onClick={resetConversation}
              className="lift glass-btn w-full px-3 py-2 text-xs"
            >
              {c.clearChat}
            </button>
          </div>
        )}

        {!panelOpen && messages.length === 1 && (
          <EmptyState title={c.profile} body={c.profileEmpty} />
        )}
      </div>
    </div>
  );
}
