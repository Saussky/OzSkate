import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { validateRequest } from '@/lib/cookies';
import { prisma } from '@/lib/prisma';
import { RESULT_LABELS, SKATE_RESULTS } from '@/lib/skate/constants';
import { calculateTrickStats } from '@/lib/skate/domain';

export const metadata: Metadata = {
  title: 'Trick stats',
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_BEST_DAY_ATTEMPTS = 3;
const MIN_BEST_SESSION_ATTEMPTS = 3;
const DAILY_GRAPH_DAYS = 28;

type Attempt = {
  id: string;
  result: keyof typeof RESULT_LABELS;
  resultScore: number;
  speedScore: number;
  notes: string | null;
  attemptedAt: Date;
  session: { id: string; name: string } | null;
};

type DailyPoint = {
  key: string;
  label: string;
  attempts: number;
  averageResult: number | null;
  landPercentage: number | null;
};

function average(values: number[]) {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function percentage(count: number, total: number) {
  if (total === 0) return null;
  return (count / total) * 100;
}

function formatNumber(value: number | null, suffix = '') {
  return value === null ? '—' : `${value.toFixed(1)}${suffix}`;
}

function formatWhole(value: number | null, suffix = '') {
  return value === null ? '—' : `${Math.round(value)}${suffix}`;
}

function formatDate(value: Date | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-AU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(value);
}

function formatShortDate(value: Date | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-AU', {
    month: 'short',
    day: 'numeric',
  }).format(value);
}

function formatDayKey(value: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
}

function daysSince(value: Date | null, now = new Date()) {
  if (!value) return null;
  return Math.max(0, Math.floor((now.getTime() - value.getTime()) / DAY_MS));
}

function plural(value: number, singular: string, pluralLabel = `${singular}s`) {
  return `${value} ${value === 1 ? singular : pluralLabel}`;
}

function scoreTone(score: number | null) {
  if (score === null) return 'text-gray-600';
  if (score >= 4) return 'text-green-700';
  if (score >= 3) return 'text-blue-700';
  if (score > 0) return 'text-amber-700';
  return 'text-red-700';
}

function buildDailySeries(attempts: Attempt[], now = new Date()): DailyPoint[] {
  const buckets = new Map<string, Attempt[]>();
  for (const attempt of attempts) {
    const key = formatDayKey(attempt.attemptedAt);
    buckets.set(key, [...(buckets.get(key) ?? []), attempt]);
  }

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  return Array.from({ length: DAILY_GRAPH_DAYS }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (DAILY_GRAPH_DAYS - 1 - index));
    const key = formatDayKey(date);
    const dayAttempts = buckets.get(key) ?? [];

    return {
      key,
      label: new Intl.DateTimeFormat('en-AU', {
        day: 'numeric',
        month: 'short',
      }).format(date),
      attempts: dayAttempts.length,
      averageResult: average(dayAttempts.map((attempt) => attempt.resultScore)),
      landPercentage: percentage(
        dayAttempts.filter((attempt) => attempt.resultScore > 0).length,
        dayAttempts.length
      ),
    };
  });
}

function dailyWindowSummary(points: DailyPoint[]) {
  const activeDays = points.filter((point) => point.attempts > 0);

  return {
    activeDays: activeDays.length,
    attempts: points.reduce((sum, point) => sum + point.attempts, 0),
    averageDailyResult: average(
      activeDays
        .map((point) => point.averageResult)
        .filter((value): value is number => value !== null)
    ),
    averageDailyLandPercentage: average(
      activeDays
        .map((point) => point.landPercentage)
        .filter((value): value is number => value !== null)
    ),
  };
}

function periodSummary(attempts: Attempt[]) {
  const lands = attempts.filter((attempt) => attempt.resultScore > 0);
  return {
    attempts: attempts.length,
    landPercentage: percentage(lands.length, attempts.length),
    averageResult: average(attempts.map((attempt) => attempt.resultScore)),
    averageSpeed: average(attempts.map((attempt) => attempt.speedScore)),
    goodOrBetterPercentage: percentage(
      attempts.filter((attempt) => attempt.resultScore >= 4).length,
      attempts.length
    ),
  };
}

function lineSegments(points: ({ x: number; y: number } | null)[]) {
  const segments: { x: number; y: number }[][] = [];
  let current: { x: number; y: number }[] = [];

  for (const point of points) {
    if (point) {
      current.push(point);
    } else if (current.length > 0) {
      segments.push(current);
      current = [];
    }
  }

  if (current.length > 0) {
    segments.push(current);
  }

  return segments;
}

function DailyImprovementGraph({ points }: { points: DailyPoint[] }) {
  const width = 640;
  const height = 260;
  const padding = { top: 18, right: 18, bottom: 44, left: 34 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const step = chartWidth / Math.max(1, points.length - 1);
  const maxAttempts = Math.max(1, ...points.map((point) => point.attempts));
  const plottedPoints = points.map((point, index) => {
    if (point.averageResult === null) return null;

    return {
      x: padding.left + index * step,
      y: padding.top + ((5 - point.averageResult) / 5) * chartHeight,
    };
  });
  const segments = lineSegments(plottedPoints);
  const lastPoint = [...plottedPoints].reverse().find(Boolean);

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-4 h-auto w-full overflow-visible"
        role="img"
        aria-label="Daily average result graph for the last 28 days"
      >
        {[0, 1, 2, 3, 4, 5].map((score) => {
          const y = padding.top + ((5 - score) / 5) * chartHeight;
          return (
            <g key={score}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                stroke="#e5e7eb"
                strokeWidth="1"
              />
              {(score === 0 || score === 3 || score === 5) && (
                <text
                  x={padding.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-gray-500 text-[11px]"
                >
                  {score}
                </text>
              )}
            </g>
          );
        })}

        {points.map((point, index) => {
          const x = padding.left + index * step;
          const barHeight = (point.attempts / maxAttempts) * 46;
          return (
            <g key={point.key}>
              <rect
                x={x - 4}
                y={height - padding.bottom - barHeight}
                width="8"
                height={barHeight}
                rx="2"
                className="fill-gray-300"
              />
              {(index === 0 || index === points.length - 1 || index % 7 === 0) && (
                <text
                  x={x}
                  y={height - 16}
                  textAnchor="middle"
                  className="fill-gray-500 text-[11px]"
                >
                  {point.label}
                </text>
              )}
            </g>
          );
        })}

        {segments.map((segment, index) => (
          <polyline
            key={index}
            fill="none"
            stroke="#111827"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="4"
            points={segment.map((point) => `${point.x},${point.y}`).join(' ')}
          />
        ))}

        {plottedPoints.map((point, index) =>
          point ? (
            <circle
              key={points[index].key}
              cx={point.x}
              cy={point.y}
              r="4"
              className="fill-white stroke-gray-900"
              strokeWidth="3"
            >
              <title>
                {points[index].label}: avg {formatNumber(points[index].averageResult)} from{' '}
                {plural(points[index].attempts, 'attempt')}
              </title>
            </circle>
          ) : null
        )}

        {lastPoint && (
          <circle
            cx={lastPoint.x}
            cy={lastPoint.y}
            r="6"
            className="fill-green-600 stroke-white"
            strokeWidth="3"
          />
        )}
      </svg>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-5 rounded-full bg-gray-900" /> Avg result
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-2 rounded-sm bg-gray-300" /> Attempts/day
        </span>
        <span>Score scale: 0 miss, 5 buttery</span>
      </div>
    </div>
  );
}

function streaks(attemptsNewestFirst: Attempt[]) {
  const oldestFirst = [...attemptsNewestFirst].reverse();
  let bestLandStreak = 0;
  let runningLandStreak = 0;

  for (const attempt of oldestFirst) {
    if (attempt.resultScore > 0) {
      runningLandStreak += 1;
      bestLandStreak = Math.max(bestLandStreak, runningLandStreak);
    } else {
      runningLandStreak = 0;
    }
  }

  let currentLandStreak = 0;
  for (const attempt of attemptsNewestFirst) {
    if (attempt.resultScore <= 0) break;
    currentLandStreak += 1;
  }

  return { bestLandStreak, currentLandStreak };
}

function StatCard({
  label,
  value,
  detail,
  tone = 'text-gray-950',
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
      <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${tone}`}>{value}</p>
      {detail && <p className="mt-1 text-sm text-gray-600">{detail}</p>}
    </div>
  );
}

function DistributionBar({
  label,
  count,
  total,
  value,
}: {
  label: string;
  count: number;
  total: number;
  value?: string;
}) {
  const width = total === 0 ? 0 : Math.round((count / total) * 100);

  return (
    <div className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-3 text-sm">
      <span className="font-medium text-gray-700">{label}</span>
      <div className="h-3 overflow-hidden rounded-full bg-gray-200">
        <div className="h-full rounded-full bg-gray-900" style={{ width: `${width}%` }} />
      </div>
      <span className="text-right text-gray-600">{value ?? count}</span>
    </div>
  );
}

export default async function TrickStatsDetailPage({
  params,
}: {
  params: Promise<{ trickId: string }>;
}) {
  const { user } = await validateRequest();
  if (!user) redirect('/login?next=/skate/stats');

  const { trickId } = await params;
  const trick = await prisma.skateTrick.findFirst({
    where: { id: trickId, userId: user.id },
    select: {
      id: true,
      name: true,
      attempts: {
        orderBy: { attemptedAt: 'desc' },
        select: {
          id: true,
          result: true,
          resultScore: true,
          speedScore: true,
          notes: true,
          attemptedAt: true,
          session: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!trick) notFound();

  const attempts = trick.attempts;
  const total = attempts.length;
  const stats = calculateTrickStats(attempts);
  const now = new Date();
  const latestAttempt = attempts[0] ?? null;
  const latestLand = attempts.find((attempt) => attempt.resultScore > 0) ?? null;
  const bestAttempt =
    attempts
      .filter((attempt) => attempt.resultScore > 0)
      .sort(
        (a, b) =>
          b.resultScore - a.resultScore ||
          b.speedScore - a.speedScore ||
          b.attemptedAt.getTime() - a.attemptedAt.getTime()
      )[0] ?? null;
  const lastSevenStart = new Date(now.getTime() - 7 * DAY_MS);
  const previousSevenStart = new Date(now.getTime() - 14 * DAY_MS);
  const lastSeven = attempts.filter(
    (attempt) => attempt.attemptedAt >= lastSevenStart && attempt.attemptedAt <= now
  );
  const previousSeven = attempts.filter(
    (attempt) =>
      attempt.attemptedAt >= previousSevenStart && attempt.attemptedAt < lastSevenStart
  );
  const allPeriod = periodSummary(attempts);
  const lastSevenPeriod = periodSummary(lastSeven);
  const previousSevenPeriod = periodSummary(previousSeven);
  const periodRows: { label: string; period: ReturnType<typeof periodSummary> }[] = [
    { label: 'Last 7d', period: lastSevenPeriod },
    { label: 'Previous 7d', period: previousSevenPeriod },
    { label: 'All time', period: allPeriod },
  ];
  const dailySeries = buildDailySeries(attempts, now);
  const previousFourteenDaily = dailyWindowSummary(dailySeries.slice(0, 14));
  const latestFourteenDaily = dailyWindowSummary(dailySeries.slice(14));
  const dailyResultDelta =
    latestFourteenDaily.averageDailyResult === null ||
    previousFourteenDaily.averageDailyResult === null
      ? null
      : latestFourteenDaily.averageDailyResult -
        previousFourteenDaily.averageDailyResult;
  const dailyLandDelta =
    latestFourteenDaily.averageDailyLandPercentage === null ||
    previousFourteenDaily.averageDailyLandPercentage === null
      ? null
      : latestFourteenDaily.averageDailyLandPercentage -
        previousFourteenDaily.averageDailyLandPercentage;
  const activeDays = new Set(attempts.map((attempt) => formatDayKey(attempt.attemptedAt)));
  const attemptsPerDay = new Map<string, Attempt[]>();

  for (const attempt of attempts) {
    const key = formatDayKey(attempt.attemptedAt);
    attemptsPerDay.set(key, [...(attemptsPerDay.get(key) ?? []), attempt]);
  }

  const busiestDay =
    [...attemptsPerDay.entries()].sort((a, b) => b[1].length - a[1].length)[0] ??
    null;
  const bestDay =
    [...attemptsPerDay.entries()]
      .map(([day, dayAttempts]) => ({
        day,
        attempts: dayAttempts.length,
        averageResult: average(dayAttempts.map((attempt) => attempt.resultScore)),
        landPercentage: percentage(
          dayAttempts.filter((attempt) => attempt.resultScore > 0).length,
          dayAttempts.length
        ),
      }))
      .filter((day) => day.attempts >= MIN_BEST_DAY_ATTEMPTS)
      .sort((a, b) => (b.averageResult ?? 0) - (a.averageResult ?? 0))[0] ?? null;

  const sessionBuckets = new Map<string, { name: string; attempts: Attempt[] }>();
  for (const attempt of attempts.filter((item) => item.session)) {
    const session = attempt.session!;
    const bucket = sessionBuckets.get(session.id) ?? { name: session.name, attempts: [] };
    bucket.attempts.push(attempt);
    sessionBuckets.set(session.id, bucket);
  }

  const bestSession =
    [...sessionBuckets.values()]
      .map((session) => ({
        name: session.name,
        attempts: session.attempts.length,
        averageResult: average(session.attempts.map((attempt) => attempt.resultScore)),
        landPercentage: percentage(
          session.attempts.filter((attempt) => attempt.resultScore > 0).length,
          session.attempts.length
        ),
      }))
      .filter((session) => session.attempts >= MIN_BEST_SESSION_ATTEMPTS)
      .sort((a, b) => (b.averageResult ?? 0) - (a.averageResult ?? 0))[0] ?? null;

  const resultCounts = SKATE_RESULTS.map((option) => ({
    ...option,
    count: attempts.filter((attempt) => attempt.result === option.result).length,
  }));
  const speedRows = [1, 2, 3, 4, 5].map((speed) => {
    const speedAttempts = attempts.filter((attempt) => attempt.speedScore === speed);
    return {
      speed,
      attempts: speedAttempts.length,
      landPercentage: percentage(
        speedAttempts.filter((attempt) => attempt.resultScore > 0).length,
        speedAttempts.length
      ),
      averageResult: average(speedAttempts.map((attempt) => attempt.resultScore)),
      goodOrBetterPercentage: percentage(
        speedAttempts.filter((attempt) => attempt.resultScore >= 4).length,
        speedAttempts.length
      ),
    };
  });
  const { bestLandStreak, currentLandStreak } = streaks(attempts);
  const attemptsWithNotes = attempts.filter((attempt) => attempt.notes).slice(0, 6);

  return (
    <div>
      <div className="mb-4">
        <Link
          href="/skate/stats"
          className="text-sm font-medium text-gray-600 underline-offset-4 hover:underline"
        >
          ← All trick stats
        </Link>
        <h1 className="mt-2 text-2xl font-bold">{trick.name}</h1>
        <p className="mt-1 text-sm text-gray-600">
          Private detail stats from {plural(total, 'attempt')}.
        </p>
      </div>

      {total === 0 ? (
        <div className="rounded-lg border border-gray-300 bg-white p-6 text-gray-600 shadow-sm">
          No attempts logged for this trick yet.
        </div>
      ) : (
        <div className="space-y-4">
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Land rate"
              value={formatNumber(stats.landPercentage, '%')}
              detail={`${stats.lands} lands from ${total} attempts`}
              tone={scoreTone(stats.averageResult)}
            />
            <StatCard
              label="Average result"
              value={formatNumber(stats.averageResult)}
              detail={`Landed cleanliness ${formatNumber(stats.averageLandedCleanliness)}`}
              tone={scoreTone(stats.averageResult)}
            />
            <StatCard
              label="Good or better"
              value={formatNumber(stats.goodOrBetterPercentage, '%')}
              detail={`Fine+ ${formatNumber(stats.fineOrBetterPercentage, '%')}`}
              tone="text-green-700"
            />
            <StatCard
              label="Average speed"
              value={formatNumber(stats.averageSpeed)}
              detail="Self-rated 1–5"
            />
          </section>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Current land streak"
              value={String(currentLandStreak)}
              detail={`Best streak ${bestLandStreak}`}
            />
            <StatCard
              label="Last attempted"
              value={
                daysSince(latestAttempt?.attemptedAt ?? null, now) === 0
                  ? 'Today'
                  : `${daysSince(latestAttempt?.attemptedAt ?? null, now)}d ago`
              }
              detail={formatDate(latestAttempt?.attemptedAt ?? null)}
            />
            <StatCard
              label="Last landed"
              value={
                latestLand
                  ? daysSince(latestLand.attemptedAt, now) === 0
                    ? 'Today'
                    : `${daysSince(latestLand.attemptedAt, now)}d ago`
                  : 'Never'
              }
              detail={latestLand ? formatDate(latestLand.attemptedAt) : 'No landed attempts'}
            />
            <StatCard
              label="Active days"
              value={String(activeDays.size)}
              detail={
                total > 0
                  ? `${formatNumber(total / Math.max(1, activeDays.size))} attempts/day`
                  : undefined
              }
            />
          </section>

          <section className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold">Daily improvement</h2>
                <p className="mt-1 text-sm text-gray-600">
                  Latest 14 calendar days compared with the previous 14.
                </p>
              </div>
              <p
                className={`text-sm font-semibold ${
                  dailyResultDelta !== null && dailyResultDelta > 0.05
                    ? 'text-green-700'
                    : dailyResultDelta !== null && dailyResultDelta < -0.05
                      ? 'text-red-700'
                      : 'text-gray-600'
                }`}
              >
                {dailyResultDelta === null
                  ? 'Need both windows'
                  : `${dailyResultDelta > 0 ? '+' : ''}${dailyResultDelta.toFixed(1)} avg result`}
              </p>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                <p className="text-xs uppercase tracking-wide text-gray-500">
                  Avg daily result
                </p>
                <p className="mt-1 text-xl font-bold">
                  {formatNumber(latestFourteenDaily.averageDailyResult)}
                </p>
                <p className="mt-1 text-xs text-gray-600">
                  Previous {formatNumber(previousFourteenDaily.averageDailyResult)}
                </p>
              </div>
              <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                <p className="text-xs uppercase tracking-wide text-gray-500">
                  Daily land rate
                </p>
                <p className="mt-1 text-xl font-bold">
                  {formatNumber(latestFourteenDaily.averageDailyLandPercentage, '%')}
                </p>
                <p className="mt-1 text-xs text-gray-600">
                  {dailyLandDelta === null
                    ? 'Previous window missing'
                    : `${dailyLandDelta > 0 ? '+' : ''}${dailyLandDelta.toFixed(1)} pts`}
                </p>
              </div>
              <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                <p className="text-xs uppercase tracking-wide text-gray-500">
                  Recent activity
                </p>
                <p className="mt-1 text-xl font-bold">
                  {latestFourteenDaily.activeDays} active days
                </p>
                <p className="mt-1 text-xs text-gray-600">
                  {latestFourteenDaily.attempts} attempts in latest 14d
                </p>
              </div>
            </div>

            <DailyImprovementGraph points={dailySeries} />
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
              <h2 className="text-lg font-semibold">Recent comparison</h2>
              <div className="mt-3 overflow-hidden rounded border border-gray-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                    <tr>
                      <th className="px-3 py-2">Window</th>
                      <th className="px-3 py-2">Attempts</th>
                      <th className="px-3 py-2">Land %</th>
                      <th className="px-3 py-2">Avg</th>
                      <th className="px-3 py-2">Good+</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {periodRows.map(({ label, period }) => (
                      <tr key={label}>
                        <th className="px-3 py-2 font-medium">{label}</th>
                        <td className="px-3 py-2">{period.attempts}</td>
                        <td className="px-3 py-2">
                          {formatNumber(period.landPercentage, '%')}
                        </td>
                        <td className="px-3 py-2">{formatNumber(period.averageResult)}</td>
                        <td className="px-3 py-2">
                          {formatNumber(period.goodOrBetterPercentage, '%')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-sm text-gray-600">
                Trend:{' '}
                {stats.recentTrend === null
                  ? 'not enough attempts in both seven-day windows'
                  : `${stats.recentTrend > 0 ? '+' : ''}${stats.recentTrend.toFixed(1)} average result`}
              </p>
            </div>

            <div className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
              <h2 className="text-lg font-semibold">Best markers</h2>
              <dl className="mt-3 space-y-3 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-600">Best attempt</dt>
                  <dd className="text-right font-medium">
                    {bestAttempt
                      ? `${RESULT_LABELS[bestAttempt.result]} · speed ${bestAttempt.speedScore} · ${formatShortDate(bestAttempt.attemptedAt)}`
                      : '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-600">
                    Best day ({MIN_BEST_DAY_ATTEMPTS}+ attempts)
                  </dt>
                  <dd className="text-right font-medium">
                    {bestDay
                      ? `${bestDay.day} · avg ${formatNumber(bestDay.averageResult)} · ${formatWhole(bestDay.landPercentage, '%')} landed`
                      : '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-600">Busiest day</dt>
                  <dd className="text-right font-medium">
                    {busiestDay ? `${busiestDay[0]} · ${plural(busiestDay[1].length, 'attempt')}` : '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-600">
                    Best session ({MIN_BEST_SESSION_ATTEMPTS}+ attempts)
                  </dt>
                  <dd className="text-right font-medium">
                    {bestSession
                      ? `${bestSession.name} · avg ${formatNumber(bestSession.averageResult)} · ${formatWhole(bestSession.landPercentage, '%')} landed`
                      : '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-gray-600">Logged in sessions</dt>
                  <dd className="text-right font-medium">
                    {sessionBuckets.size} sessions ·{' '}
                    {attempts.filter((attempt) => attempt.session).length} attempts
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
              <h2 className="text-lg font-semibold">Result distribution</h2>
              <div className="mt-4 space-y-3">
                {resultCounts.map((result) => (
                  <DistributionBar
                    key={result.result}
                    label={result.shortLabel}
                    count={result.count}
                    total={total}
                    value={`${result.count} · ${formatWhole(percentage(result.count, total), '%')}`}
                  />
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
              <h2 className="text-lg font-semibold">By speed</h2>
              <div className="mt-3 overflow-hidden rounded border border-gray-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                    <tr>
                      <th className="px-3 py-2">Speed</th>
                      <th className="px-3 py-2">Attempts</th>
                      <th className="px-3 py-2">Land %</th>
                      <th className="px-3 py-2">Avg</th>
                      <th className="px-3 py-2">Good+</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {speedRows.map((row) => (
                      <tr key={row.speed}>
                        <th className="px-3 py-2 font-medium">{row.speed}</th>
                        <td className="px-3 py-2">{row.attempts}</td>
                        <td className="px-3 py-2">
                          {formatNumber(row.landPercentage, '%')}
                        </td>
                        <td className="px-3 py-2">{formatNumber(row.averageResult)}</td>
                        <td className="px-3 py-2">
                          {formatNumber(row.goodOrBetterPercentage, '%')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {attemptsWithNotes.length > 0 && (
            <section className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
              <h2 className="text-lg font-semibold">Recent notes</h2>
              <ul className="mt-3 divide-y divide-gray-200">
                {attemptsWithNotes.map((attempt) => (
                  <li key={attempt.id} className="py-3 text-sm">
                    <p className="font-medium">
                      {RESULT_LABELS[attempt.result]} · speed {attempt.speedScore} ·{' '}
                      {formatDate(attempt.attemptedAt)}
                    </p>
                    <p className="mt-1 break-words text-gray-700">{attempt.notes}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
