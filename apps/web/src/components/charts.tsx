"use client";

import { useId } from "react";
import { cn } from "./ui";

export function AreaChart({
  values,
  labels,
  height = 140,
  color = "#0a84ff",
  valueFormatter = (value: number) => String(value)
}: {
  values: number[];
  labels?: string[];
  height?: number;
  color?: string;
  valueFormatter?: (value: number) => string;
}) {
  const id = useId().replace(/:/g, "");
  const safe = values.length ? values : [0, 0];
  const max = Math.max(...safe, 1);
  const min = Math.min(...safe, 0);
  const width = 600;
  const heightPx = height;
  const padding = 8;
  const step = (width - padding * 2) / Math.max(1, safe.length - 1);
  const points = safe.map((value, index) => {
    const x = padding + index * step;
    const y = padding + (1 - (value - min) / (max - min || 1)) * (heightPx - padding * 2);
    return [x, y] as const;
  });
  const line = points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${points[points.length - 1][0].toFixed(1)} ${heightPx - padding} L${points[0][0].toFixed(1)} ${heightPx - padding} Z`;

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${heightPx}`} className="w-full" style={{ height }} preserveAspectRatio="none">
        <defs>
          <linearGradient id={`area-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.24" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((fraction) => (
          <line
            key={fraction}
            x1={0}
            x2={width}
            y1={heightPx * fraction}
            y2={heightPx * fraction}
            stroke="currentColor"
            className="text-black/[0.05]"
            strokeDasharray="3 5"
          />
        ))}
        <path d={area} fill={`url(#area-${id})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {points.map(([x, y], index) => (
          <circle key={index} cx={x} cy={y} r={2.4} fill="white" stroke={color} strokeWidth="1.6">
            <title>{valueFormatter(safe[index])}</title>
          </circle>
        ))}
      </svg>
      {labels?.length ? (
        <div className="mt-2 flex justify-between text-[9px] text-black/30">
          {labels.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function BarChart({
  data,
  height = 150,
  color = "#0a84ff",
  formatter = (value: number) => String(value)
}: {
  data: Array<{ label: string; value: number }>;
  height?: number;
  color?: string;
  formatter?: (value: number) => string;
}) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="flex items-end gap-3" style={{ height }}>
      {data.map((entry) => (
        <div key={entry.label} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
          <span className="text-[9px] font-medium tabular-nums text-black/40 opacity-0 transition group-hover:opacity-100">
            {formatter(entry.value)}
          </span>
          <div className="relative w-full max-w-[46px] flex-1 overflow-hidden rounded-t-md bg-black/[0.035]">
            <div
              className="absolute bottom-0 w-full rounded-t-md transition-all duration-500 group-hover:opacity-80"
              style={{ height: `${Math.max(3, (entry.value / max) * 100)}%`, background: color }}
            />
          </div>
          <span className="w-full truncate text-center text-[9px] text-black/35">{entry.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Donut({
  segments,
  size = 132,
  thickness = 14,
  centerLabel,
  centerValue
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0) || 1;
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#f0f0f2" strokeWidth={thickness} />
          {segments.map((segment) => {
            const fraction = segment.value / total;
            const dash = fraction * circumference;
            const circle = (
              <circle
                key={segment.label}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth={thickness}
                strokeDasharray={`${Math.max(0, dash - 2)} ${circumference - Math.max(0, dash - 2)}`}
                strokeDashoffset={-offset}
                strokeLinecap="round"
              />
            );
            offset += dash;
            return circle;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[20px] font-semibold tracking-tight text-ink">{centerValue}</span>
          <span className="text-[9px] uppercase tracking-[0.12em] text-black/30">{centerLabel}</span>
        </div>
      </div>
      <div className="space-y-2">
        {segments.map((segment) => (
          <div key={segment.label} className="flex items-center gap-2 text-[11px]">
            <span className="h-2 w-2 rounded-full" style={{ background: segment.color }} />
            <span className="text-black/50">{segment.label}</span>
            <span className="ml-auto font-mono text-[10px] text-black/65">{segment.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProgressBar({
  value,
  max = 100,
  color = "#0a84ff",
  className
}: {
  value: number;
  max?: number;
  color?: string;
  className?: string;
}) {
  const percentage = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-black/[0.06]", className)}>
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${percentage}%`, background: color }} />
    </div>
  );
}
