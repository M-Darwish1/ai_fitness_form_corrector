import React from "react";
import { scoreColorHex } from "../core/constants";

export const GlassCard = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & {
    elevation?: "base" | "raised" | "overlay";
  }
>(function GlassCard({ children, className = "", elevation = "base", ...rest }, ref) {
  const cls =
    elevation === "raised"
      ? "glass-raised"
      : elevation === "overlay"
        ? "glass-overlay"
        : "glass-base";
  return (
    <div ref={ref} className={`${cls} rounded-[22px] ${className}`} {...rest}>
      {children}
    </div>
  );
});

export function ScoreBadge({
  score,
  size = "sm",
}: {
  score: number | null | undefined;
  size?: "sm" | "md" | "lg";
}) {
  if (score === null || score === undefined) {
    return (
      <span className="font-mono-num text-[var(--text-muted)] text-xs">—</span>
    );
  }
  const color = scoreColorHex(score);
  const label = score >= 85 ? "clean" : score >= 65 ? "fair" : "faults";
  const pad =
    size === "lg"
      ? "px-3 py-1 text-base font-semibold"
      : size === "md"
        ? "px-2.5 py-0.5 text-sm font-semibold"
        : "px-2 py-0.5 text-xs font-medium";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-mono-num ${pad}`}
      style={{
        color,
        backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)`,
        border: `1px solid color-mix(in srgb, ${color} 30%, transparent)`,
      }}
      title={`${score}/100 (${label})`}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: color }}
      />
      {Math.round(score)}
    </span>
  );
}

export function SkeletonCard({ className = "h-28" }: { className?: string }) {
  return (
    <div
      className={`glass-base rounded-[22px] animate-pulse bg-white/5 ${className}`}
    />
  );
}
