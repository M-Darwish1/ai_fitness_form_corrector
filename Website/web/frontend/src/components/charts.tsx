import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { scoreColor } from "../lib/format";

const axisStyle = { fontSize: 11, fill: "var(--text-muted)" } as const;
const gridStroke = "var(--grid-line)";

const tooltipStyle: React.CSSProperties = {
  background: "var(--glass-overlay-bg)",
  border: "1px solid var(--glass-border-strong)",
  borderRadius: 12,
  fontSize: 12,
  color: "var(--text-primary)",
  boxShadow: "var(--glass-shadow)",
};

function TableFallback({ rows, unit }: { rows: Array<{ label: string; value: number | null }>; unit?: string }) {
  return (
    <details className="mt-2 text-xs text-[var(--text-muted)]">
      <summary className="cursor-pointer select-none">Data table</summary>
      <div className="max-h-48 overflow-auto mt-2">
        <table className="w-full text-left">
          <thead>
            <tr className="text-[var(--text-dim)]">
              <th className="py-1 font-medium">Point</th>
              <th className="py-1 font-medium text-right">Value</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.label}-${i}`} className="border-t border-[var(--glass-border)]">
                <td className="py-1">{r.label}</td>
                <td className="py-1 text-right font-mono-num">
                  {r.value === null ? "—" : `${Math.round(r.value * 10) / 10}${unit ? ` ${unit}` : ""}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function TrendChart({
  data,
  color = "var(--accent-blue)",
  unit,
  height = 190,
  domain,
  description,
  area = true,
  digits = 1,
}: {
  data: Array<{ label: string; value: number | null }>;
  color?: string;
  unit?: string;
  height?: number;
  domain?: [number | "auto", number | "auto"];
  description: string;
  area?: boolean;
  digits?: number;
}) {
  const clean = data.map((d) => ({ ...d, value: d.value ?? null }));
  if (!clean.length) {
    return <div className="h-[120px] flex items-center justify-center text-xs text-[var(--text-muted)]">No data in this range.</div>;
  }
  const Chart = area ? AreaChart : LineChart;
  return (
    <div>
      <div style={{ height }} role="img" aria-label={description}>
        <ResponsiveContainer width="100%" height="100%">
          <Chart data={clean} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id={`fill-${color.replace(/[^a-z]/gi, "")}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.4} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={gridStroke} strokeDasharray="3 4" vertical={false} />
            <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tick={axisStyle} tickLine={false} axisLine={false} domain={domain ?? ["auto", "auto"]} width={44} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelStyle={{ color: "var(--text-muted)" }}
              formatter={(v) => [`${Number(v).toFixed(digits)}${unit ? ` ${unit}` : ""}`, ""]}
            />
            {area ? (
              <Area
                type="monotone"
                dataKey="value"
                stroke={color}
                strokeWidth={2}
                fill={`url(#fill-${color.replace(/[^a-z]/gi, "")})`}
                dot={false}
                connectNulls
              />
            ) : (
              <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2} dot={false} connectNulls />
            )}
          </Chart>
        </ResponsiveContainer>
      </div>
      <TableFallback rows={data} unit={unit} />
    </div>
  );
}

export function BarsChart({
  data,
  color = "var(--accent-blue)",
  unit,
  height = 190,
  description,
  domain,
}: {
  data: Array<{ label: string; value: number | null }>;
  color?: string;
  unit?: string;
  height?: number;
  description: string;
  domain?: [number | "auto", number | "auto"];
}) {
  if (!data.length) {
    return <div className="h-[120px] flex items-center justify-center text-xs text-[var(--text-muted)]">No data in this range.</div>;
  }
  return (
    <div>
      <div style={{ height }} role="img" aria-label={description}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid stroke={gridStroke} strokeDasharray="3 4" vertical={false} />
            <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} minTickGap={20} />
            <YAxis tick={axisStyle} tickLine={false} axisLine={false} domain={domain ?? [0, "auto"]} width={44} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelStyle={{ color: "var(--text-muted)" }}
              formatter={(v) => [`${Math.round(Number(v) * 10) / 10}${unit ? ` ${unit}` : ""}`, ""]}
            />
            <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <TableFallback rows={data} unit={unit} />
    </div>
  );
}

export function RepScoreChart({
  reps,
  onSelect,
  selected,
  height = 190,
}: {
  reps: Array<{ n: number; score: number | null; faults?: string[] }>;
  onSelect?: (n: number) => void;
  selected?: number | null;
  height?: number;
}) {
  if (!reps.length) {
    return <div className="h-[120px] flex items-center justify-center text-xs text-[var(--text-muted)]">This session has no scored reps.</div>;
  }
  const data = reps.map((r) => ({
    label: String(r.n),
    value: r.score ?? 0,
    n: r.n,
    faults: r.faults ?? [],
  }));
  return (
    <div style={{ height }} role="img" aria-label="Rep-by-rep form score. Each bar is one rep; colour shows clean, fair or faults.">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke={gridStroke} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} />
          <YAxis domain={[0, 100]} tick={axisStyle} tickLine={false} axisLine={false} width={44} />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={{ color: "var(--text-muted)" }}
            formatter={(v, _name, item) => {
              const faults = (item?.payload as { faults?: string[] } | undefined)?.faults ?? [];
              return [`${v}/100${faults.length ? ` · ${faults.join(", ")}` : " · clean"}`, "Rep"];
            }}
            labelFormatter={(label) => `Rep ${label}`}
          />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={26} onClick={(d) => onSelect?.((d as { n?: number }).n ?? 0)}>
            {data.map((d) => (
              <Cell
                key={d.n}
                fill={scoreColor(d.value)}
                opacity={selected && selected !== d.n ? 0.45 : 1}
                style={{ cursor: onSelect ? "pointer" : "default" }}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <TableFallback rows={reps.map((r) => ({ label: `Rep ${r.n}`, value: r.score }))} unit="/100" />
    </div>
  );
}

export function WeeklyChart({
  data,
  height = 210,
}: {
  data: Array<{ label: string; reps: number; sessions: number; hold_s?: number }>;
  height?: number;
}) {
  if (!data.length) {
    return <div className="h-[120px] flex items-center justify-center text-xs text-[var(--text-muted)]">No data in this range.</div>;
  }
  return (
    <div>
      <div style={{ height }} role="img" aria-label="Weekly reps and sessions for the last 12 training weeks.">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid stroke={gridStroke} strokeDasharray="3 4" vertical={false} />
            <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} minTickGap={8} />
            <YAxis yAxisId="left" tick={axisStyle} tickLine={false} axisLine={false} width={44} />
            <YAxis yAxisId="right" orientation="right" tick={axisStyle} tickLine={false} axisLine={false} width={30} allowDecimals={false} />
            <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: "var(--text-muted)" }} />
            <Bar yAxisId="left" dataKey="reps" name="Reps" fill="var(--accent-blue)" opacity={0.75} radius={[4, 4, 0, 0]} maxBarSize={26} />
            <Line yAxisId="right" dataKey="sessions" name="Sessions" stroke="var(--accent-green)" strokeWidth={2} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-[var(--text-muted)]">
        <summary className="cursor-pointer select-none">Data table</summary>
        <table className="w-full text-left mt-2">
          <thead>
            <tr className="text-[var(--text-dim)]">
              <th className="py-1 font-medium">Week</th>
              <th className="py-1 font-medium text-right">Reps</th>
              <th className="py-1 font-medium text-right">Sessions</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label} className="border-t border-[var(--glass-border)]">
                <td className="py-1">{d.label}</td>
                <td className="py-1 text-right font-mono-num">{d.reps}</td>
                <td className="py-1 text-right font-mono-num">{d.sessions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

export function ConfusionHeatmap({
  labels,
  matrix,
}: {
  labels: string[];
  matrix: number[][];
}) {
  if (!labels.length || !matrix.length) {
    return <p className="text-xs text-[var(--text-muted)]">Confusion matrix not found in the project files.</p>;
  }
  const max = Math.max(1, ...matrix.flat());
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-0.5 text-[10px]" aria-label="Confusion matrix heatmap">
        <thead>
          <tr>
            <th className="p-1" />
            {labels.map((l) => (
              <th key={l} className="p-1 font-medium text-[var(--text-muted)] rotate-[-40deg] origin-bottom-left whitespace-nowrap">
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => (
            <tr key={labels[i]}>
              <th className="p-1 font-medium text-[var(--text-muted)] text-right whitespace-nowrap">{labels[i]}</th>
              {row.map((v, j) => {
                const alpha = i === j ? 0.15 + 0.75 * (v / max) : Math.max(0, 0.85 * (v / max));
                return (
                  <td
                    key={j}
                    title={`Actual ${labels[i]} → predicted ${labels[j]}: ${v}`}
                    className="w-9 h-9 text-center font-mono-num rounded-md"
                    style={{
                      background: i === j ? `rgba(var(--heatmap-rgb), ${alpha})` : v ? `rgba(248, 113, 113, ${alpha})` : "var(--surface-control)",
                      color: v ? "#fff" : "var(--text-dim)",
                    }}
                  >
                    {v || ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
