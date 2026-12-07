import React, { useMemo, useState } from 'react';
import { ArrowRight, BarChart3, CheckCircle2, Clock, Target, TrendingUp } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  computePeriodAnalytics,
  type AnalyticsPeriod,
} from '../../lib/analytics';
import { formatMinutesCompact, toLocalDateStr } from '../../lib/dateUtils';

const PERIOD_TABS: Array<{ id: AnalyticsPeriod; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'last_7_days', label: 'Last 7 days' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
];

export const DashboardAnalyticsCard: React.FC = () => {
  const { workspace, setActiveNav } = useWorkspace();
  const [period, setPeriod] = useState<AnalyticsPeriod>('last_7_days');
  const [activeBucketKey, setActiveBucketKey] = useState<string | null>(null);

  const todayStr = toLocalDateStr(new Date());

  const report = useMemo(
    () =>
      computePeriodAnalytics({
        period,
        focusSessions: workspace.focusSessions,
        tasks: workspace.tasks,
        todayStr,
        weeklyStudyTargetMinutes: workspace.preferences.weeklyStudyTargetMinutes || 900,
      }),
    [
      period,
      workspace.focusSessions,
      workspace.tasks,
      todayStr,
      workspace.preferences.weeklyStudyTargetMinutes,
    ]
  );

  const inspectedBucket = useMemo(() => {
    if (report.buckets.length === 0) return null;
    if (activeBucketKey) {
      const found = report.buckets.find((b) => b.key === activeBucketKey);
      if (found) return found;
    }
    return report.buckets.find((b) => b.isCurrent) || report.buckets[report.buckets.length - 1];
  }, [report.buckets, activeBucketKey]);

  const maxMinutes = Math.max(
    30,
    ...report.buckets.map((b) => b.studyMinutes)
  );

  // SVG chart coordinate system
  const svgHeight = 172;
  const chartTop = 14;
  const chartBottom = 144;
  const plotHeight = chartBottom - chartTop;
  const svgWidth = Math.max(520, report.buckets.length * 24);
  const slotWidth = svgWidth / Math.max(1, report.buckets.length);
  const barWidth = Math.max(8, Math.min(34, slotWidth * 0.58));

  const deltaText =
    report.studyMinutesDelta === 0
      ? 'Even with prior period'
      : report.studyMinutesDelta > 0
        ? `+${formatMinutesCompact(report.studyMinutesDelta)} vs prior`
        : `-${formatMinutesCompact(Math.abs(report.studyMinutesDelta))} vs prior`;

  return (
    <section
      className="rounded-2xl border p-5 space-y-5"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {/* Header + Period Selector */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h3 className="font-editorial text-lg font-semibold whitespace-nowrap">
                Study Analytics
              </h3>
              <span className="text-xs font-mono whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                · {report.periodLabel}
              </span>
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Completed study sessions and finished tasks
            </p>
          </div>

          <button
            type="button"
            onClick={() => setActiveNav('analytics')}
            className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 pt-1 whitespace-nowrap"
            style={{ color: 'var(--accent-primary)' }}
          >
            <span>Full Report</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {PERIOD_TABS.map((tab) => {
            const active = period === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setPeriod(tab.id);
                  setActiveBucketKey(null);
                }}
                className="px-3 py-1.5 min-h-[32px] rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4 Key Period Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          className="rounded-xl border p-3.5 min-w-0"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            <span className="truncate">Study Time</span>
            <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
          </div>
          <div
            data-testid="analytics-total-study-time"
            className="font-mono text-xl font-semibold tabular-nums mt-1"
          >
            {formatMinutesCompact(report.totalStudyMinutes)}
          </div>
          <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
            {deltaText}
          </div>
        </div>

        <div
          className="rounded-xl border p-3.5 min-w-0"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            <span className="truncate">Study Sessions</span>
            <TrendingUp className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--status-info)' }} />
          </div>
          <div className="font-mono text-xl font-semibold tabular-nums mt-1">
            {report.completedSessionsCount}
          </div>
          <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
            Completed blocks
          </div>
        </div>

        <div
          className="rounded-xl border p-3.5 min-w-0"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            <span className="truncate">Tasks Done</span>
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--status-success)' }} />
          </div>
          <div className="font-mono text-xl font-semibold tabular-nums mt-1">
            {report.completedTasksCount}
          </div>
          <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
            {report.overdueTasksCount > 0
              ? `${report.overdueTasksCount} overdue open`
              : '0 overdue open'}
          </div>
        </div>

        <div
          className="rounded-xl border p-3.5 min-w-0"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            <span className="truncate">Goal Progress</span>
            <Target className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--status-revision)' }} />
          </div>
          <div className="font-mono text-xl font-semibold tabular-nums mt-1">
            {report.goalProgressPercent}%
          </div>
          <div className="text-[11px] mt-0.5 font-mono tabular-nums truncate" style={{ color: 'var(--text-muted)' }}>
            Target {formatMinutesCompact(report.goalTargetMinutes)}
          </div>
        </div>
      </div>

      {/* Interactive Bar Chart */}
      <div
        className="rounded-xl border p-4 space-y-3"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {inspectedBucket ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>
                {inspectedBucket.fullLabel}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>·</span>
              <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {formatMinutesCompact(inspectedBucket.studyMinutes)}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>·</span>
              <span className="font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {inspectedBucket.sessionCount} session{inspectedBucket.sessionCount === 1 ? '' : 's'}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>·</span>
              <span className="font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {inspectedBucket.completedTasksCount} task{inspectedBucket.completedTasksCount === 1 ? '' : 's'} done
              </span>
            </div>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>Select a bar to inspect breakdown</span>
          )}

          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Click or tap any bar to inspect
          </span>
        </div>

        {report.totalStudyMinutes === 0 && report.completedTasksCount === 0 ? (
          <div className="py-6 text-center space-y-1.5">
            <BarChart3 className="w-5 h-5 mx-auto" style={{ color: 'var(--text-muted)' }} />
            <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              No completed study sessions recorded for {report.periodLabel.toLowerCase()} yet.
            </p>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Log a Focus Timer session or complete a task to populate this chart.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-44 min-w-[440px] select-none"
              role="img"
              aria-label={`Study time bar chart for ${report.periodLabel}`}
            >
              {/* Horizontal Reference Lines */}
              {[0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = chartBottom - plotHeight * ratio;
                return (
                  <g key={ratio}>
                    <line
                      x1={0}
                      y1={y}
                      x2={svgWidth}
                      y2={y}
                      stroke="var(--border-subtle)"
                      strokeDasharray="3 4"
                      strokeWidth={1}
                    />
                    <text
                      x={4}
                      y={y - 3}
                      fontSize={9}
                      fill="var(--text-muted)"
                      className="font-mono"
                    >
                      {formatMinutesCompact(Math.round(maxMinutes * ratio))}
                    </text>
                  </g>
                );
              })}

              {/* Baseline */}
              <line
                x1={0}
                y1={chartBottom}
                x2={svgWidth}
                y2={chartBottom}
                stroke="var(--border-strong)"
                strokeWidth={1}
              />

              {/* Bars */}
              {report.buckets.map((bucket, idx) => {
                const xCenter = idx * slotWidth + slotWidth / 2;
                const x = xCenter - barWidth / 2;
                const barH =
                  bucket.studyMinutes > 0
                    ? Math.max(6, (bucket.studyMinutes / maxMinutes) * plotHeight)
                    : 3;
                const y = chartBottom - barH;
                const isInspected = inspectedBucket?.key === bucket.key;
                const showLabel =
                  report.buckets.length <= 14 || idx % 3 === 0 || idx === report.buckets.length - 1;

                return (
                  <g
                    key={bucket.key}
                    onClick={() => setActiveBucketKey(bucket.key)}
                    onMouseEnter={() => setActiveBucketKey(bucket.key)}
                    className="cursor-pointer"
                  >
                    {/* Invisible wider hit area for mobile taps */}
                    <rect
                      x={idx * slotWidth}
                      y={0}
                      width={slotWidth}
                      height={svgHeight}
                      fill="transparent"
                    />
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barH}
                      rx={4}
                      fill={
                        bucket.studyMinutes === 0
                          ? 'var(--border-subtle)'
                          : isInspected || bucket.isCurrent
                            ? 'var(--accent-primary)'
                            : 'var(--accent-hover)'
                      }
                      opacity={bucket.studyMinutes === 0 ? 0.55 : isInspected ? 1 : 0.72}
                    />
                    {showLabel ? (
                      <text
                        x={xCenter}
                        y={chartBottom + 16}
                        textAnchor="middle"
                        fontSize={10}
                        fill={
                          isInspected || bucket.isCurrent
                            ? 'var(--accent-primary)'
                            : 'var(--text-muted)'
                        }
                        className="font-mono"
                      >
                        {bucket.label}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>
    </section>
  );
};
