/**
 * Stage 3E: Zero-Dependency Accessible SVG Visualizations for Dewas Municipal Intelligence.
 *
 * Every visualization includes:
 * - Title
 * - Units / measurement basis
 * - Reporting period
 * - Source classification badges
 * - Accessible methodology & limitations tooltip/drawer
 * - Honest empty and insufficient-data states
 */

import React, { useState, useMemo } from 'react';
import { Info, AlertCircle } from 'lucide-react';
import { DATA_CLASSIFICATION_INFO, DataClassification } from '../../../core/types/municipal';
import { MetricProvenanceMetadata } from '../../../core/types/intelligence';

export const ClassificationBadge: React.FC<{ classification: DataClassification }> = ({ classification }) => {
  const info = DATA_CLASSIFICATION_INFO[classification];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
        info?.badgeColor || 'bg-slate-800 text-slate-300 border-slate-700'
      }`}
      title={info?.description}
    >
      {info?.label || classification}
    </span>
  );
};

export const ProvenanceHeader: React.FC<{
  provenance: MetricProvenanceMetadata;
  compact?: boolean;
}> = ({ provenance, compact = false }) => {
  const [showDetails, setShowDetails] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className={`${compact ? 'text-xs' : 'text-sm'} font-bold text-white`}>{provenance.title}</h3>
            <button
              type="button"
              onClick={() => setShowDetails((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-cyan-300 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-lg transition-colors"
              aria-expanded={showDetails}
              title="Inspect what is measured, included records, and limitations"
            >
              <Info size={11} />
              <span>{showDetails ? 'Hide Methodology' : 'Methodology & Limits'}</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400 mt-1">
            <span>
              <strong className="text-slate-300">Unit:</strong> {provenance.unit}
            </span>
            <span>
              <strong className="text-slate-300">Period:</strong> {provenance.reportingPeriod}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {provenance.sourceClassifications.map((cls) => (
            <ClassificationBadge key={cls} classification={cls} />
          ))}
        </div>
      </div>

      {showDetails && (
        <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 text-[11px] text-slate-300 space-y-1.5">
          <div>
            <span className="font-semibold text-cyan-300">What is measured:</span> {provenance.whatIsMeasured}
          </div>
          <div>
            <span className="font-semibold text-cyan-300">Records included:</span> {provenance.includedRecordsDescription}
          </div>
          {provenance.limitations.length > 0 && (
            <div>
              <span className="font-semibold text-amber-300">Limitations & Caveats:</span>
              <ul className="list-disc pl-4 mt-0.5 space-y-0.5 text-slate-400">
                {provenance.limitations.map((lim, i) => (
                  <li key={i}>{lim}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// STACKED CLASSIFICATION BAR
// ============================================================================

const CLASSIFICATION_BAR_COLORS: Record<DataClassification, string> = {
  VERIFIED_OFFICIAL: '#10b981', // emerald
  HISTORICAL_OFFICIAL: '#f59e0b', // amber
  CITIZEN_REPORTED: '#3b82f6', // blue
  AI_OBSERVED: '#a855f7', // purple
  ESTIMATED: '#f97316', // orange
  SIMULATED: '#6366f1', // indigo
};

export const StackedClassificationBar: React.FC<{
  counts: Record<DataClassification, number>;
  title?: string;
  unit?: string;
  reportingPeriod?: string;
}> = ({ counts, title = 'Records by Data Source Classification', unit = 'Record Counts', reportingPeriod }) => {
  const entries = (Object.keys(counts) as DataClassification[])
    .map((key) => ({ key, count: counts[key] || 0 }))
    .filter((e) => e.count > 0);
  const total = entries.reduce((sum, e) => sum + e.count, 0);

  if (total === 0) {
    return (
      <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400 flex items-center gap-2">
        <AlertCircle size={15} className="text-slate-500 shrink-0" />
        <span>No operational records available in the selected mode and reporting period.</span>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-white">{title}</div>
        <div className="text-[10px] text-slate-400">
          Total: <strong className="text-white">{total}</strong> ({unit}){reportingPeriod ? ` • ${reportingPeriod}` : ''}
        </div>
      </div>

      <div
        className="w-full h-4 rounded-full overflow-hidden bg-slate-950 flex border border-slate-800"
        role="img"
        aria-label={`${title}: total ${total} records`}
      >
        {entries.map((e) => {
          const pct = (e.count / total) * 100;
          return (
            <div
              key={e.key}
              style={{ width: `${pct}%`, backgroundColor: CLASSIFICATION_BAR_COLORS[e.key] }}
              title={`${DATA_CLASSIFICATION_INFO[e.key]?.label || e.key}: ${e.count} (${pct.toFixed(1)}%)`}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        {entries.map((e) => (
          <div key={e.key} className="flex items-center gap-1.5 text-[11px] text-slate-300 bg-slate-950/70 px-2.5 py-1 rounded-lg border border-slate-800">
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: CLASSIFICATION_BAR_COLORS[e.key] }}
            />
            <span>{DATA_CLASSIFICATION_INFO[e.key]?.label || e.key}:</span>
            <strong className="text-white">{e.count}</strong>
            <span className="text-slate-500">({((e.count / total) * 100).toFixed(1)}%)</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// HORIZONTAL BAR CHART (WARD / CATEGORY COMPARISON)
// ============================================================================

export interface BarDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  secondaryLabel?: string;
  badge?: string;
  colorClass?: string;
}

export const HorizontalBarChart: React.FC<{
  title: string;
  unit: string;
  reportingPeriod: string;
  classifications: DataClassification[];
  data: BarDatum[];
  emptyMessage?: string;
}> = ({ title, unit, reportingPeriod, classifications, data, emptyMessage }) => {
  const maxVal = Math.max(...data.map((d) => d.value), 0);

  return (
    <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-white">{title}</h4>
          <p className="text-[10px] text-slate-400">
            Unit: {unit} • Period: {reportingPeriod}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {classifications.map((c) => (
            <ClassificationBadge key={c} classification={c} />
          ))}
        </div>
      </div>

      {data.length === 0 || maxVal === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
          {emptyMessage || 'Insufficient or empty data for the selected filters.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {data.map((item, idx) => {
            const pct = Math.max(2, Math.round((item.value / maxVal) * 100));
            const secPct =
              item.secondaryValue !== undefined && maxVal > 0
                ? Math.round((item.secondaryValue / maxVal) * 100)
                : 0;
            return (
              <div key={`${item.label}-${idx}`} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-slate-200 font-medium truncate">{item.label}</span>
                    {item.badge && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <div className="text-slate-300 font-mono shrink-0">
                    <strong>{item.value}</strong>
                    {item.secondaryValue !== undefined && (
                      <span className="text-[10px] text-emerald-400 ml-1.5">
                        ({item.secondaryValue} {item.secondaryLabel || 'verified'})
                      </span>
                    )}
                  </div>
                </div>
                <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800/80 relative">
                  <div
                    className={`h-full rounded-full ${item.colorClass || 'bg-cyan-500/80'}`}
                    style={{ width: `${pct}%` }}
                  />
                  {item.secondaryValue !== undefined && secPct > 0 && (
                    <div
                      className="h-full bg-emerald-400 rounded-full absolute top-0 left-0"
                      style={{ width: `${Math.min(secPct, pct)}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// DONUT CHART (ONLY RENDERED WHEN DENOMINATOR IS CLEAR & > 0)
// ============================================================================

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export const CompositionDonutChart: React.FC<{
  title: string;
  unit: string;
  reportingPeriod: string;
  classifications: DataClassification[];
  slices: DonutSlice[];
  emptyMessage?: string;
}> = ({ title, unit, reportingPeriod, classifications, slices, emptyMessage }) => {
  const nonZero = slices.filter((s) => s.value > 0);
  const total = nonZero.reduce((sum, s) => sum + s.value, 0);

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let cumulativePct = 0;

  return (
    <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-white">{title}</h4>
          <p className="text-[10px] text-slate-400">
            Denominator: {total} ({unit}) • Period: {reportingPeriod}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {classifications.map((c) => (
            <ClassificationBadge key={c} classification={c} />
          ))}
        </div>
      </div>

      {total === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
          {emptyMessage || 'No observations available — donut chart omitted without a valid denominator.'}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5 pt-1">
          <div className="relative w-32 h-32 shrink-0">
            <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" role="img" aria-label={title}>
              <circle cx="60" cy="60" r={radius} fill="none" stroke="#1e293b" strokeWidth="16" />
              {nonZero.map((s, idx) => {
                const pct = s.value / total;
                const dash = pct * circumference;
                const offset = -cumulativePct * circumference;
                cumulativePct += pct;
                return (
                  <circle
                    key={`${s.label}-${idx}`}
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="16"
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={offset}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="text-lg font-extrabold text-white leading-none">{total}</span>
              <span className="text-[9px] text-slate-400 mt-0.5">Total</span>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-1 gap-1.5 w-full">
            {nonZero.map((s) => (
              <div key={s.label} className="flex items-center justify-between text-[11px] bg-slate-950/60 px-2.5 py-1.5 rounded-lg border border-slate-800/80">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                  <span className="text-slate-200 truncate">{s.label}</span>
                </div>
                <span className="font-mono text-white shrink-0">
                  {s.value} <span className="text-slate-400">({((s.value / total) * 100).toFixed(1)}%)</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// TREND LINE CHART (TIME SERIES)
// ============================================================================

export interface TrendPoint {
  date: string;
  seriesA: number;
  seriesB?: number;
}

export const TrendLineChart: React.FC<{
  title: string;
  unit: string;
  reportingPeriod: string;
  classifications: DataClassification[];
  points: TrendPoint[];
  seriesALabel: string;
  seriesAColor?: string;
  seriesBLabel?: string;
  seriesBColor?: string;
  emptyMessage?: string;
  allowCumulativeToggle?: boolean;
}> = ({
  title,
  unit,
  reportingPeriod,
  classifications,
  points,
  seriesALabel,
  seriesAColor = '#38bdf8',
  seriesBLabel,
  seriesBColor = '#10b981',
  emptyMessage,
  allowCumulativeToggle = true,
}) => {
  const [viewMode, setViewMode] = useState<'daily' | 'cumulative'>('daily');

  // Compute effective points based on Daily vs Cumulative view mode
  const effectivePoints = useMemo(() => {
    if (viewMode === 'daily') return points;
    let cumA = 0;
    let cumB = 0;
    return points.map((p) => {
      cumA += p.seriesA;
      cumB += p.seriesB ?? 0;
      return {
        date: p.date,
        seriesA: cumA,
        seriesB: seriesBLabel !== undefined ? cumB : undefined,
      };
    });
  }, [points, viewMode, seriesBLabel]);

  const maxVal = Math.max(
    1,
    ...effectivePoints.map((p) => Math.max(p.seriesA, p.seriesB ?? 0))
  );

  const activeUnit = viewMode === 'cumulative' ? 'Running Cumulative Total' : unit;
  const activeSeriesALabel =
    viewMode === 'cumulative'
      ? seriesALabel.toLowerCase().includes('report')
        ? 'Cumulative Reports Received'
        : `Cumulative ${seriesALabel}`
      : seriesALabel;
  const activeSeriesBLabel = seriesBLabel
    ? viewMode === 'cumulative'
      ? seriesBLabel.toLowerCase().includes('resol')
        ? 'Cumulative Resolutions Verified'
        : `Cumulative ${seriesBLabel}`
      : seriesBLabel
    : undefined;

  // Generate distinct integer ticks on the Y-axis (never duplicate labels)
  const integerTicks = useMemo(() => {
    if (maxVal <= 0) return [0];
    if (maxVal === 1) return [0, 1];
    if (maxVal === 2) return [0, 1, 2];
    if (maxVal === 3) return [0, 1, 2, 3];
    if (maxVal <= 5) return [0, 2, maxVal];
    const step = Math.ceil(maxVal / 3);
    const ticks = [0];
    for (let val = step; val < maxVal; val += step) {
      ticks.push(val);
    }
    ticks.push(maxVal);
    return Array.from(new Set(ticks)).sort((a, b) => a - b);
  }, [maxVal]);

  const width = 460;
  const height = 145;
  const padX = 32;
  const padY = 20;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2 - 10; // Reserve room for X-axis labels

  const getCoords = (idx: number, val: number) => {
    const x =
      effectivePoints.length <= 1
        ? padX + innerW / 2
        : padX + (idx / (effectivePoints.length - 1)) * innerW;
    const y = padY + innerH - (val / maxVal) * innerH;
    return { x, y };
  };

  const pathA = effectivePoints
    .map((p, i) => {
      const { x, y } = getCoords(i, p.seriesA);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const pathB = activeSeriesBLabel
    ? effectivePoints
        .map((p, i) => {
          const { x, y } = getCoords(i, p.seriesB ?? 0);
          return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ')
    : '';

  const formatShortDate = (isoStr: string) => {
    try {
      const parts = isoStr.split('-').map(Number);
      if (parts.length === 3) {
        const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
      }
      return isoStr.slice(5);
    } catch {
      return isoStr;
    }
  };

  const formatTooltipDate = (isoStr: string) => {
    try {
      const parts = isoStr.split('-').map(Number);
      if (parts.length === 3) {
        const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
        return d.toLocaleDateString('en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        });
      }
      return isoStr;
    } catch {
      return isoStr;
    }
  };

  return (
    <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-bold text-white">{title}</h4>
            {allowCumulativeToggle && points.length > 1 && (
              <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[10px]">
                <button
                  type="button"
                  onClick={() => setViewMode('daily')}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                    viewMode === 'daily'
                      ? 'bg-cyan-900/70 text-cyan-200 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Daily
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cumulative')}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                    viewMode === 'cumulative'
                      ? 'bg-cyan-900/70 text-cyan-200 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Cumulative
                </button>
              </div>
            )}
          </div>
          <p className="text-[10px] text-slate-400">
            Unit: {activeUnit} • Period: {reportingPeriod}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {classifications.map((c) => (
            <ClassificationBadge key={c} classification={c} />
          ))}
        </div>
      </div>

      {effectivePoints.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
          {emptyMessage || 'No timestamped records available for trend visualization.'}
        </div>
      ) : (
        <>
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full min-w-[320px] h-36"
              role="img"
              aria-label={`${title} (${activeUnit})`}
            >
              {/* Horizontal Integer Gridlines */}
              {integerTicks.map((tickVal) => {
                const y = padY + innerH - (tickVal / maxVal) * innerH;
                return (
                  <g key={tickVal}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={width - padX}
                      y2={y}
                      stroke="#1e293b"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={6}
                      y={y + 3}
                      fontSize="9"
                      fill="#64748b"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      {tickVal}
                    </text>
                  </g>
                );
              })}

              {/* Series A Line */}
              {effectivePoints.length > 1 && (
                <path
                  d={pathA}
                  fill="none"
                  stroke={seriesAColor}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Series B Line */}
              {activeSeriesBLabel && effectivePoints.length > 1 && (
                <path
                  d={pathB}
                  fill="none"
                  stroke={seriesBColor}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Data Points with Rich Tooltips */}
              {effectivePoints.map((p, idx) => {
                const cA = getCoords(idx, p.seriesA);
                const cB = activeSeriesBLabel ? getCoords(idx, p.seriesB ?? 0) : null;
                const tooltipText = `${formatTooltipDate(p.date)}\n• ${activeSeriesALabel}: ${p.seriesA}${
                  activeSeriesBLabel ? `\n• ${activeSeriesBLabel}: ${p.seriesB ?? 0}` : ''
                }`;

                // Calculate which X labels to display to avoid crowding
                const showXLabel =
                  effectivePoints.length <= 5 ||
                  idx === 0 ||
                  idx === effectivePoints.length - 1 ||
                  idx === Math.floor(effectivePoints.length / 2);

                return (
                  <g key={p.date}>
                    <circle
                      cx={cA.x}
                      cy={cA.y}
                      r="4"
                      fill={seriesAColor}
                      className="cursor-pointer hover:r-5 transition-all"
                    >
                      <title>{tooltipText}</title>
                    </circle>
                    {cB && (
                      <circle
                        cx={cB.x}
                        cy={cB.y}
                        r="4"
                        fill={seriesBColor}
                        className="cursor-pointer hover:r-5 transition-all"
                      >
                        <title>{tooltipText}</title>
                      </circle>
                    )}
                    {showXLabel && (
                      <text
                        x={cA.x}
                        y={height - 2}
                        textAnchor="middle"
                        fontSize="9"
                        fill="#94a3b8"
                        fontFamily="monospace"
                      >
                        {formatShortDate(p.date)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-1.5 rounded-full" style={{ backgroundColor: seriesAColor }} />
                <span className="font-medium text-slate-200">{activeSeriesALabel}</span>
              </div>
              {activeSeriesBLabel && (
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-1.5 rounded-full" style={{ backgroundColor: seriesBColor }} />
                  <span className="font-medium text-slate-200">{activeSeriesBLabel}</span>
                </div>
              )}
            </div>
            <span className="text-[10px] text-slate-500 italic">
              Hover on data points for exact values and dates
            </span>
          </div>
        </>
      )}
    </div>
  );
};
