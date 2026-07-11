import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import SkateAttempts from '@/components/skate/skateAttempts';
import { validateRequest } from '@/lib/cookies';
import { prisma } from '@/lib/prisma';
import { RESULT_LABELS, SKATE_RESULTS } from '@/lib/skate/constants';
import { calculateTrickStats, isLandedResult } from '@/lib/skate/domain';

export const metadata: Metadata = {
  title: 'Trick stats',
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_BEST_DAY_ATTEMPTS = 3;
const MIN_BEST_SESSION_ATTEMPTS = 3;
const SESSION_GRAPH_LIMIT = 12;

type Attempt = {
  id: string;
  result: keyof typeof RESULT_LABELS;
  resultScore: number;
  speedScore: number;
  notes: string | null;
  attemptedAt: Date;
  session: { id: string; name: string; startedAt: Date } | null;
};

type SessionPoint = {
  id: string;
  name: string;
  label: string;
  startedAt: Date;
  attempts: number;
  averageResult: number | null;
  landPercentage: number | null;
  goodOrBetterPercentage: number | null;
  averageSpeed: number | null;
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

function buildSessionSeries(attempts: Attempt[]): SessionPoint[] {
  const buckets = new Map<
    string,
    { name: string; startedAt: Date; attempts: Attempt[] }
  >();

  for (const attempt of attempts) {
    if (!attempt.session) continue;

    const bucket = buckets.get(attempt.session.id) ?? {
      name: attempt.session.name,
      startedAt: attempt.session.startedAt,
      attempts: [],
    };
    bucket.attempts.push(attempt);
    buckets.set(attempt.session.id, bucket);
  }

  return [...buckets.entries()]
    .map(([id, session]) => {
      const sessionAttempts = session.attempts;

      return {
        id,
        name: session.name,
        label: new Intl.DateTimeFormat('en-AU', {
          day: 'numeric',
          month: 'short',
        }).format(session.startedAt),
        startedAt: session.startedAt,
        attempts: sessionAttempts.length,
        averageResult: average(
          sessionAttempts.map((attempt) => attempt.resultScore)
        ),
        landPercentage: percentage(
          sessionAttempts.filter((attempt) => isLandedResult(attempt.result)).length,
          sessionAttempts.length
        ),
        goodOrBetterPercentage: percentage(
          sessionAttempts.filter((attempt) => attempt.resultScore >= 4).length,
          sessionAttempts.length
        ),
        averageSpeed: average(
          sessionAttempts.map((attempt) => attempt.speedScore)
        ),
      };
    })
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
}

function periodSummary(attempts: Attempt[]) {
  const lands = attempts.filter((attempt) => isLandedResult(attempt.result));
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

function SessionImprovementGraph({ points }: { points: SessionPoint[] }) {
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
        aria-label="Session-by-session average result graph"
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
            <g key={point.id}>
              <rect
                x={x - 4}
                y={height - padding.bottom - barHeight}
                width="8"
                height={barHeight}
                rx="2"
                className="fill-gray-300"
              />
              {(index === 0 ||
                index === points.length - 1 ||
                index % 3 === 0) && (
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
              key={points[index].id}
              cx={point.x}
              cy={point.y}
              r="4"
              className="fill-white stroke-gray-900"
              strokeWidth="3"
            >
              <title>
                {points[index].name}: avg {formatNumber(points[index].averageResult)} from{' '}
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
          <span className="h-3 w-2 rounded-sm bg-gray-300" /> Attempts/session
        </span>
        <span>Score scale: 0 miss/stomped, 5 buttery</span>
      </div>
    </div>
  );
}

function streaks(attemptsNewestFirst: Attempt[]) {
  const oldestFirst = [...attemptsNewestFirst].reverse();
  let bestLandStreak = 0;
  let runningLandStreak = 0;

  for (const attempt of oldestFirst) {
    if (isLandedResult(attempt.result)) {
      runningLandStreak += 1;
      bestLandStreak = Math.max(bestLandStreak, runningLandStreak);
    } else {
      runningLandStreak = 0;
    }
  }

  let currentLandStreak = 0;
  for (const attempt of attemptsNewestFirst) {
    if (!isLandedResult(attempt.result)) break;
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
          session: { select: { id: true, name: true, startedAt: true } },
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
  const latestLand = attempts.find((attempt) => isLandedResult(attempt.result)) ?? null;
  const bestAttempt =
    attempts
      .filter((attempt) => isLandedResult(attempt.result))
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
  const sessionSeries = buildSessionSeries(attempts);
  const graphedSessions = sessionSeries.slice(-SESSION_GRAPH_LIMIT);
  const latestSession = sessionSeries[sessionSeries.length - 1] ?? null;
  const previousSession = sessionSeries[sessionSeries.length - 2] ?? null;
  const sessionResultDelta =
    latestSession?.averageResult === null ||
    latestSession?.averageResult === undefined ||
    previousSession?.averageResult === null ||
    previousSession?.averageResult === undefined
      ? null
      : latestSession.averageResult - previousSession.averageResult;
  const sessionLandDelta =
    latestSession?.landPercentage === null ||
    latestSession?.landPercentage === undefined ||
    previousSession?.landPercentage === null ||
    previousSession?.landPercentage === undefined
      ? null
      : latestSession.landPercentage - previousSession.landPercentage;
  const sessionedAttemptCount = sessionSeries.reduce(
    (sum, session) => sum + session.attempts,
    0
  );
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
          dayAttempts.filter((attempt) => isLandedResult(attempt.result)).length,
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
          session.attempts.filter((attempt) => isLandedResult(attempt.result)).length,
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
        speedAttempts.filter((attempt) => isLandedResult(attempt.result)).length,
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
          <section className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
            <h2 className="text-lg font-semibold">Recent attempts</h2>
            <p className="mt-1 text-sm text-gray-600">
              Oldest to newest across your latest 100 attempts.
            </p>
            <div className="mt-4 overflow-x-auto pb-1">
              <SkateAttempts
                attempts={attempts.slice(0, 100).reverse()}
                className="w-max"
              />
            </div>
          </section>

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
                <h2 className="text-lg font-semibold">Session-by-session improvement</h2>
                <p className="mt-1 text-sm text-gray-600">
                  Latest session compared with the previous session. Graph shows up to the last {SESSION_GRAPH_LIMIT} sessions.
                </p>
              </div>
              <p
                className={`text-sm font-semibold ${
                  sessionResultDelta !== null && sessionResultDelta > 0.05
                    ? 'text-green-700'
                    : sessionResultDelta !== null && sessionResultDelta < -0.05
                      ? 'text-red-700'
                      : 'text-gray-600'
                }`}
              >
                {sessionResultDelta === null
                  ? 'Need 2 sessions'
                  : `${sessionResultDelta > 0 ? '+' : ''}${sessionResultDelta.toFixed(1)} avg result`}
              </p>
            </div>

            {sessionSeries.length === 0 ? (
              <div className="mt-4 rounded-md border border-dashed border-gray-300 bg-gray-50 p-4 text-sm text-gray-600">
                No sessioned attempts for this trick yet. Start a session from the Log tab to track session-by-session progression.
              </div>
            ) : (
              <>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                    <p className="text-xs uppercase tracking-wide text-gray-500">
                      Latest session avg
                    </p>
                    <p className="mt-1 text-xl font-bold">
                      {formatNumber(latestSession?.averageResult ?? null)}
                    </p>
                    <p className="mt-1 text-xs text-gray-600">
                      Previous {formatNumber(previousSession?.averageResult ?? null)}
                    </p>
                  </div>
                  <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                    <p className="text-xs uppercase tracking-wide text-gray-500">
                      Latest land rate
                    </p>
                    <p className="mt-1 text-xl font-bold">
                      {formatNumber(latestSession?.landPercentage ?? null, '%')}
                    </p>
                    <p className="mt-1 text-xs text-gray-600">
                      {sessionLandDelta === null
                        ? 'Need previous session'
                        : `${sessionLandDelta > 0 ? '+' : ''}${sessionLandDelta.toFixed(1)} pts`}
                    </p>
                  </div>
                  <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                    <p className="text-xs uppercase tracking-wide text-gray-500">
                      Session coverage
                    </p>
                    <p className="mt-1 text-xl font-bold">
                      {sessionSeries.length} sessions
                    </p>
                    <p className="mt-1 text-xs text-gray-600">
                      {sessionedAttemptCount} of {total} attempts in sessions
                    </p>
                  </div>
                </div>

                <SessionImprovementGraph points={graphedSessions} />
              </>
            )}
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
