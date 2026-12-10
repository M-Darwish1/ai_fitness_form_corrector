import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Camera,
  ChevronRight,
  Loader2,
  Search,
  X,
} from "lucide-react";
import { PageHeader, Chip, EmptyState, ErrorPanel, Tabs, inputCls } from "../components/ui";
import { GlassCard } from "../components/GlassPrimitives";
import { Reveal } from "../components/Reveal";
import { usePreferences } from "../context/PreferencesContext";
import { useCopy } from "../lib/useCopy";
import { useKnowledge } from "../api/hooks";
import type { KnowledgeArticle, KnowledgeSection } from "../lib/types";

const COPY = {
  en: {
    eyebrow: "Knowledge base · local notes",
    title: "Learn",
    subtitle:
      "Fault explanations, coaching cues, and camera setups come from the same knowledge files the coach cites in chat.",
    articles: "Articles",
    faults: "Fault catalogue",
    specs: "Camera setups",
    search: "Search the knowledge base",
    empty: "No article matches that search.",
    sections: "sections",
    priority: "priority",
    penalty: "penalty",
    regions: "highlighted regions",
    cue: "Cue",
    ask: "Ask the coach",
    read: "Read explanation",
    track: "Track",
    signal: "signal",
    mode: "mode",
    angles: "thresholds",
    camera: "camera",
    serverHits: "Knowledge search",
    noHits: "No matches in the knowledge index.",
    source: "Source",
    resultsFor: "Results for",
    clear: "Clear",
    hold: "hold",
    reps: "reps",
    of: "of",
  },
  ar: {
    eyebrow: "قاعدة المعرفة · ملاحظات محلية",
    title: "المعرفة",
    subtitle:
      "شروح الأخطاء وتوجيهات المدرب وإعدادات الكاميرا تأتي من نفس ملفات المعرفة التي يستشهد بها المدرب في المحادثة.",
    articles: "المقالات",
    faults: "فهرس الأخطاء",
    specs: "إعدادات الكاميرا",
    search: "ابحث في قاعدة المعرفة",
    empty: "لا يوجد مقال يطابق هذا البحث.",
    sections: "أقسام",
    priority: "الأولوية",
    penalty: "الخصم",
    regions: "المناطق المميزة",
    cue: "التوجيه",
    ask: "اسأل المدرب",
    read: "اقرأ الشرح",
    track: "تتبّع",
    signal: "الإشارة",
    mode: "النمط",
    angles: "الحدود",
    camera: "الكاميرا",
    serverHits: "بحث المعرفة",
    noHits: "لا نتائج في فهرس المعرفة.",
    source: "المصدر",
    resultsFor: "نتائج",
    clear: "مسح",
    hold: "ثبات",
    reps: "تكرار",
    of: "من",
  },
};

interface Hit {
  kind: string;
  id: string;
  title: string;
  topic?: string;
  text: string;
  score: number;
}

type Tab = "articles" | "faults" | "specs";

export default function Learn() {
  const c = useCopy(COPY.en, COPY.ar);
  const { t, formatFault } = usePreferences();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const knowledge = useKnowledge();

  const [tab, setTab] = useState<Tab>("articles");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [debounced, setDebounced] = useState(params.get("q") ?? "");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [hitsLoading, setHitsLoading] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(query.trim()), 300);
    return () => window.clearTimeout(id);
  }, [query]);

  useEffect(() => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (query.trim()) next.set("q", query.trim());
      else next.delete("q");
      return next;
    }, { replace: true });
  }, [query, setParams]);

  useEffect(() => {
    if (debounced.length < 2) {
      setHits(null);
      return;
    }
    let alive = true;
    setHitsLoading(true);
    fetch(`/api/knowledge/search?q=${encodeURIComponent(debounced)}&k=8`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { hits?: Hit[] } | null) => {
        if (alive) setHits(data?.hits ?? []);
      })
      .catch(() => {
        if (alive) setHits([]);
      })
      .finally(() => {
        if (alive) setHitsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [debounced]);

  const articles = knowledge.data?.articles ?? [];
  const filteredArticles = useMemo(() => {
    const q = debounced.toLowerCase();
    if (!q) return articles;
    return articles.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.sections.some((s) => s.title.toLowerCase().includes(q) || s.body.toLowerCase().includes(q)),
    );
  }, [articles, debounced]);

  const selected: KnowledgeArticle | null = useMemo(() => {
    if (!filteredArticles.length) return null;
    const found = filteredArticles.find((a) => a.slug === selectedSlug);
    return found ?? filteredArticles[0];
  }, [filteredArticles, selectedSlug]);

  useEffect(() => {
    if (debounced) setTab("articles");
  }, [debounced]);

  const openArticle = (slug: string) => {
    setSelectedSlug(slug);
    setTab("articles");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const faultKeys = Object.keys(knowledge.data?.faults ?? {});

  const askAboutFault = (key: string) => {
    const prompt = `Explain the "${formatFault(key)}" fault, which joints to watch, and one drill to fix it.`;
    navigate("/chat", { state: { prompt } });
  };

  return (
    <div className="max-w-[1300px] mx-auto px-4 md:px-6 py-6">
      <PageHeader eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} />

      <div className="relative mb-4">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-dim)]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={c.search}
          className={`${inputCls} ps-9 pe-9`}
          aria-label={c.search}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--text-dim)] hover:text-[var(--text-primary)]"
            aria-label={c.clear}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {debounced.length >= 2 && (
        <Reveal>
        <GlassCard className="p-3 mb-4">
          <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1.5 flex items-center gap-1.5">
            <BookOpen className="w-3 h-3" /> {c.serverHits}
            {hitsLoading && <Loader2 className="w-3 h-3 animate-spin" />}
          </div>
          {hits && hits.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">{c.noHits}</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-1.5">
              {(hits ?? []).map((h, idx) => {
                const article = articles.find(
                  (a) => a.title === h.title || a.sections.some((s) => s.id === h.id || s.title === h.title),
                );
                return (
                  <button
                    key={`${h.kind}-${h.id}-${idx}`}
                    type="button"
                    onClick={() => {
                      if (article) {
                        openArticle(article.slug);
                        const el = document.getElementById(`sec-${h.id}`);
                        el?.scrollIntoView({ behavior: "smooth", block: "start" });
                      } else {
                        setQuery(h.title);
                      }
                    }}
                    className="lift text-start rounded-lg border border-[var(--glass-border)] bg-[var(--surface-control)] px-2.5 py-1.5 hover:border-[var(--accent-teal)]/40"
                  >
                    <div className="text-xs font-medium truncate">{h.title}</div>
                    <div className="text-[10px] text-[var(--text-muted)] line-clamp-2">{h.text}</div>
                    <div className="text-[9px] uppercase tracking-[0.1em] text-[var(--text-dim)] mt-0.5">
                      {h.kind} · {h.topic ?? ""} · {h.score.toFixed(2)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </GlassCard>
        </Reveal>
      )}

      <Tabs
        tabs={[
          { value: "articles", label: `${c.articles} (${articles.length})` },
          { value: "faults", label: `${c.faults} (${faultKeys.length})` },
          { value: "specs", label: c.specs },
        ]}
        value={tab}
        onChange={setTab}
      />

      {knowledge.isLoading ? (
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] py-10 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" /> {t.common.loading}
        </div>
      ) : knowledge.isError ? (
        <ErrorPanel message={String(knowledge.error)} onRetry={() => void knowledge.refetch()} />
      ) : tab === "articles" ? (
        <div className="grid lg:grid-cols-[300px_minmax(0,1fr)] gap-4 items-start">
          <div className="space-y-1.5 stagger lg:sticky lg:top-4">
            {debounced && (
              <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)] px-1 mb-1">
                {c.resultsFor} “{debounced}”
              </div>
            )}
            {filteredArticles.length === 0 ? (
              <GlassCard className="p-3">
                <EmptyState title={c.empty} />
              </GlassCard>
            ) : (
              filteredArticles.map((a) => (
                <button
                  key={a.slug}
                  type="button"
                  onClick={() => setSelectedSlug(a.slug)}
                  className={`lift w-full text-start rounded-xl border px-3 py-2 ${
                    selected?.slug === a.slug
                      ? "border-[var(--accent-teal)]/45 bg-[var(--accent-teal)]/10"
                      : "border-[var(--glass-border)] bg-[var(--surface-control)] hover:border-[var(--accent-teal)]/30"
                  }`}
                >
                  <div className="text-xs font-medium leading-snug">{a.title}</div>
                  <div className="text-[10px] text-[var(--text-dim)] mt-0.5">
                    {a.sections.length} {c.sections} · {a.filename}
                  </div>
                </button>
              ))
            )}
          </div>

          {selected ? (
            <article className="glass-base rounded-[22px] p-5">
              <header className="border-b border-[var(--glass-border)] pb-3 mb-3">
                <div className="text-[10px] uppercase tracking-[0.14em] text-[var(--text-dim)]">{c.source}: {selected.filename}</div>
                <h1 className="text-xl font-semibold tracking-tight mt-1">{selected.title}</h1>
              </header>
              <div className="space-y-4">
                {selected.sections.map((section) => (
                  <Reveal key={section.id}>
                    <section id={`sec-${section.id}`} className="scroll-mt-4">
                      {section.title && (
                        <h2 className="text-sm font-semibold mb-1.5 flex items-center gap-1.5">
                          <span className="w-1 h-1 rounded-full bg-[var(--accent-teal)]" />
                          {section.title}
                        </h2>
                      )}
                      <div className="knowledge-prose">{renderBody(section.body, section)}</div>
                    </section>
                  </Reveal>
                ))}
              </div>
              <div className="mt-4 pt-3 border-t border-[var(--glass-border)] flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => navigate("/chat", { state: { prompt: `Summarise the key points from the article "${selected.title}" for my training.` } })}
                  className="glass-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  {c.ask} <ArrowRight className="w-3.5 h-3.5 rtl-flip" />
                </button>
              </div>
            </article>
          ) : null}
        </div>
      ) : tab === "faults" ? (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2.5 stagger">
          {Object.entries(knowledge.data?.faults ?? {}).map(([key, fault]) => (
            <GlassCard key={key} id={`fault-${key}`} className="p-3.5 scroll-mt-4">
              <div className="flex items-start justify-between gap-2">
                <div className="font-medium text-sm">{fault.label || formatFault(key)}</div>
                <Chip tone={(fault.priority ?? 0) === 0 ? "warn" : "default"}>
                  {c.priority} {fault.priority ?? 0}
                </Chip>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-1 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--accent-amber)]" />
                {fault.cue ?? "—"}
              </p>
              <div className="flex flex-wrap gap-1 mt-2">
                <Chip>{c.penalty} {fault.penalty ?? 0}</Chip>
                {(fault.regions ?? []).map((r) => (
                  <Chip key={r} tone="info">{r}</Chip>
                ))}
              </div>
              <div className="flex gap-2 mt-2.5">
                <button type="button" onClick={() => askAboutFault(key)} className="glass-btn px-2.5 py-1 text-[11px]">
                  {c.ask}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuery(fault.label || key);
                    setTab("articles");
                  }}
                  className="glass-btn px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                >
                  {c.read} <ChevronRight className="w-3 h-3 rtl-flip" />
                </button>
              </div>
            </GlassCard>
          ))}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2.5 stagger">
          {Object.entries(knowledge.data?.specs ?? {}).map(([key, spec]) => (
            <GlassCard key={key} className="p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium text-sm">{t.exercises[key as keyof typeof t.exercises] ?? key}</div>
                <Chip tone="info">{spec.mode === "hold" ? c.hold : c.reps}</Chip>
              </div>
              <dl className="mt-2 space-y-0.5 text-[11px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-dim)]">{c.signal}</dt>
                  <dd className="font-mono-num">{spec.signal}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-dim)]">{c.angles}</dt>
                  <dd className="font-mono-num">
                    {spec.start_below} / {spec.bottom_below} / {spec.lockout_above}°
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-dim)]">{c.camera}</dt>
                  <dd className="text-end">{spec.camera_hint ?? "—"}</dd>
                </div>
              </dl>
              <Link
                to={`/coach?exercise=${encodeURIComponent(key)}`}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-green)]/35 bg-[var(--accent-green)]/10 px-2.5 py-1 text-[11px] text-[var(--accent-green)] hover:bg-[var(--accent-green)]/15"
              >
                <Camera className="w-3.5 h-3.5" /> {c.track}
              </Link>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}

function renderInline(text: string, section: KnowledgeSection): ReactNode[] {
  const nodes: ReactNode[] = [];
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  parts.forEach((part, idx) => {
    if (!part) return;
    if (part.startsWith("**") && part.endsWith("**")) {
      nodes.push(<strong key={idx}>{part.slice(2, -2)}</strong>);
    } else if (part.startsWith("`") && part.endsWith("`")) {
      nodes.push(
        <code key={idx} className="font-mono text-[0.92em] rounded bg-[var(--surface-control)] px-1 py-0.5">
          {part.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(<Fragment key={idx}>{part}</Fragment>);
    }
  });
  void section;
  return nodes.length ? nodes : [text];
}

function renderBody(body: string, section: KnowledgeSection): ReactNode {
  const lines = body.split(/\r?\n/);
  const out: ReactNode[] = [];
  let bullets: string[] = [];
  let key = 0;

  const flush = () => {
    if (!bullets.length) return;
    out.push(
      <ul key={`ul-${key++}`} className="list-disc list-inside space-y-0.5 text-sm text-[var(--text-muted)] leading-relaxed">
        {bullets.map((b, i) => (
          <li key={i}>{renderInline(b, section)}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length;
      out.push(
        <h3
          key={`h-${key++}`}
          className={`font-semibold mt-1 ${level <= 2 ? "text-sm" : "text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]"}`}
        >
          {heading[2]}
        </h3>,
      );
      continue;
    }
    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    if (bullet) {
      bullets.push(bullet[1]);
      continue;
    }
    flush();
    out.push(
      <p key={`p-${key++}`} className="text-sm text-[var(--text-muted)] leading-relaxed">
        {renderInline(line, section)}
      </p>,
    );
  }
  flush();
  return out.length ? out : <p className="text-sm text-[var(--text-muted)]">—</p>;
}
