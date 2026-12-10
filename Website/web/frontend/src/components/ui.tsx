import React, { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, ChevronRight, Copy, X } from "lucide-react";
import { GlassCard } from "./GlassPrimitives";
import { useReveal } from "./Reveal";
import { scoreColor } from "../lib/format";

export { SkeletonCard } from "./GlassPrimitives";

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
      <div className="min-w-0">
        {eyebrow && (
          <div className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-dim)] mb-1">
            {eyebrow}
          </div>
        )}
        <h1 className="text-[29px] md:text-[34px] font-semibold tracking-tight leading-tight">{title}</h1>
        {subtitle && <p className="text-[16px] text-[var(--text-muted)] mt-1 max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  actions,
  children,
  className = "",
  elevation = "base",
}: {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  elevation?: "base" | "raised" | "overlay";
}) {
  const reveal = useReveal<HTMLDivElement>();
  return (
    <GlassCard ref={reveal.ref} elevation={elevation} className={`${reveal.className} p-5 md:p-6 ${className}`}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            {title && <h2 className="text-[16px] font-semibold tracking-wide text-[var(--text-primary)]">{title}</h2>}
            {subtitle && <p className="text-[14px] text-[var(--text-muted)] mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
      )}
      {children}
    </GlassCard>
  );
}

export function DeltaBadge({ value, suffix = "" }: { value: number | null | undefined; suffix?: string }) {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${
        up ? "text-[var(--accent-green)]" : "text-[var(--accent-red)]"
      }`}
      title={`${up ? "+" : ""}${value}${suffix} vs previous period`}
    >
      <Icon className="w-3 h-3" strokeWidth={2} />
      {Math.abs(value).toLocaleString("en-US", { maximumFractionDigits: 1 })}
      {suffix}
    </span>
  );
}

export function Sparkline({
  values,
  color = "var(--accent-blue)",
  width = 84,
  height = 28,
}: {
  values: number[];
  color?: string;
  width?: number;
  height?: number;
}) {
  if (!values || values.length < 2) {
    return <div style={{ width, height }} aria-hidden="true" />;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (width - 2) + 1;
    const y = height - 2 - ((v - min) / span) * (height - 5);
    return [x, y] as const;
  });
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${width - 1},${height} L1,${height} Z`;
  const id = `spark-${Math.abs(hash(values.join(",")))}`;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

function useCountUp(target: number | null | undefined) {
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [display, setDisplay] = useState<number | null>(() =>
    target === null || target === undefined ? null : reduced ? target : 0,
  );
  const fromRef = useRef(0);

  useEffect(() => {
    if (target === null || target === undefined) {
      setDisplay(null);
      return;
    }
    if (reduced) {
      setDisplay(target);
      fromRef.current = target;
      return;
    }
    const from = fromRef.current;
    const started = performance.now();
    const duration = 900;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(from + (target - from) * eased);
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
      }
    };
    raf = requestAnimationFrame(tick);
    // Guarantees the final value even while rAF is suspended (background tab).
    const settle = window.setTimeout(() => {
      setDisplay(target);
      fromRef.current = target;
    }, duration + 120);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settle);
    };
  }, [target, reduced]);

  return display;
}

export function StatCard({
  label,
  value,
  count,
  format,
  unit,
  delta,
  spark,
  hint,
  sparkColor,
  testId,
}: {
  label: string;
  value: string;
  count?: number | null;
  format?: (n: number) => string;
  unit?: string;
  delta?: number | null;
  spark?: number[];
  hint?: string;
  sparkColor?: string;
  testId?: string;
}) {
  const animated = useCountUp(count);
  const shown =
    count !== undefined && count !== null && animated !== null
      ? (format ?? ((n: number) => Math.round(n).toLocaleString("en-US")))(animated)
      : value;
  return (
    <GlassCard className="p-5 flex flex-col justify-between min-h-[132px]" data-testid={testId}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12px] uppercase tracking-[0.12em] text-[var(--text-muted)]">{label}</span>
        {delta !== undefined && <DeltaBadge value={delta} />}
      </div>
      <div className="flex items-end justify-between gap-2 mt-3">
        <div className="font-mono-num text-[34px] leading-none font-semibold text-[var(--text-primary)]">
          {shown}
          {unit && <span className="text-[13px] font-medium text-[var(--text-muted)] ms-1">{unit}</span>}
        </div>
        {spark && <Sparkline values={spark} color={sparkColor} width={96} height={32} />}
      </div>
      {hint && <div className="text-xs text-[var(--text-dim)] mt-2 truncate" title={hint}>{hint}</div>}
    </GlassCard>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  size = "md",
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  label?: string;
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex items-center rounded-xl border border-[var(--glass-border)] bg-[var(--surface-control)] p-0.5" role="group" aria-label={label}>
      {options.map((opt) => (
        <button
          key={String(opt.value)}
          type="button"
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
          className={`rounded-[10px] font-medium transition-colors ${
            size === "sm" ? "px-2 py-1 text-[11px]" : "px-2.5 py-1.5 text-xs"
          } ${
            value === opt.value
              ? "bg-[var(--glass-raised-bg)] text-[var(--text-primary)] shadow-sm"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export const inputCls =
  "glass-input w-full px-3 py-2 text-sm placeholder:text-[var(--text-dim)]";

export const selectCls = `${inputCls} appearance-none pe-8`;

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-[var(--text-dim)] mt-1">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 rounded-full border transition-colors ${
        checked ? "bg-[var(--accent-green)]/80 border-[var(--accent-green)]" : "bg-[var(--surface-control)] border-[var(--glass-border)]"
      }`}
    >
      <span
        className={`absolute top-0.5 h-4.5 w-4.5 rounded-full bg-white transition-transform ${
          checked ? "translate-x-[22px]" : "translate-x-0.5"
        }`}
        style={{ width: 18, height: 18 }}
      />
    </button>
  );
}

export function Chip({ children, tone = "default", title }: { children: React.ReactNode; tone?: "default" | "good" | "warn" | "bad" | "info"; title?: string }) {
  const map: Record<string, string> = {
    default: "border-[var(--glass-border)] text-[var(--text-muted)] bg-[var(--surface-control)]",
    good: "border-[var(--accent-green)]/40 text-[var(--accent-green)] bg-[var(--accent-green)]/10",
    warn: "border-[var(--accent-amber)]/40 text-[var(--accent-amber)] bg-[var(--accent-amber)]/10",
    bad: "border-[var(--accent-red)]/40 text-[var(--accent-red)] bg-[var(--accent-red)]/10",
    info: "border-[var(--accent-blue)]/40 text-[var(--accent-blue)] bg-[var(--accent-blue)]/10",
  };
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${map[tone]}`}>
      {children}
    </span>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4">
      <div className="w-10 h-10 rounded-2xl border border-[var(--glass-border)] bg-[var(--surface-control)] flex items-center justify-center mb-3">
        <span className="w-2 h-2 rounded-full bg-[var(--accent-teal)]" />
      </div>
      <div className="text-sm font-medium">{title}</div>
      {body && <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <GlassCard className="p-5 border-[var(--accent-red)]/30">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-[var(--accent-red)] shrink-0 mt-0.5" strokeWidth={1.75} />
        <div className="min-w-0">
          <div className="text-sm font-medium">Something went wrong</div>
          <p className="text-xs text-[var(--text-muted)] mt-1 break-words">{message}</p>
          {onRetry && (
            <button type="button" onClick={onRetry} className="glass-btn mt-3 px-3 py-1.5 text-xs">
              Try again
            </button>
          )}
        </div>
      </div>
    </GlassCard>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-[var(--glass-border)] mb-4" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          role="tab"
          aria-selected={value === tab.value}
          type="button"
          onClick={() => onChange(tab.value)}
          className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            value === tab.value
              ? "border-[var(--accent-green)] text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div className="absolute inset-0 bg-black/55 overlay-fade" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`modal-panel relative glass-overlay w-full ${wide ? "max-w-4xl" : "max-w-lg"} max-h-[92vh] overflow-y-auto rounded-t-[22px] sm:rounded-[22px] p-5`}
      >
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="glass-btn p-1.5" aria-label="Close">
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="glass-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1.5"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          window.setTimeout(() => setDone(false), 1600);
        } catch {
          setDone(false);
        }
      }}
    >
      <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
      {done ? "Copied" : label}
    </button>
  );
}

export function ScoreRing({ score, size = 64, label }: { score: number | null; size?: number; label?: string }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const val = score ?? 0;
  const color = scoreColor(score);
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} title={label ?? `Score ${score ?? "—"}`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-control)" strokeWidth="5" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={`${(val / 100) * c} ${c}`}
          style={{ transition: "stroke-dasharray 220ms ease-out" }}
        />
      </svg>
      <span className="absolute font-mono-num font-semibold" style={{ color, fontSize: size * 0.28 }}>
        {score === null ? "—" : Math.round(score)}
      </span>
    </div>
  );
}

export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--accent-blue)] hover:underline text-xs">
      {children}
      <ChevronRight className="w-3 h-3 rtl-flip" />
    </a>
  );
}
