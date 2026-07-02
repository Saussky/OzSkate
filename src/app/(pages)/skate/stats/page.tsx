import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { validateRequest } from '@/lib/cookies';
import { prisma } from '@/lib/prisma';
import { calculateTrickStats } from '@/lib/skate/domain';

export const metadata: Metadata = {
  title: 'Stats',
};

function formatNumber(value: number | null, suffix = '') {
  return value === null ? '—' : `${value.toFixed(1)}${suffix}`;
}

function formatTrend(value: number | null) {
  if (value === null) return '—';
  if (Math.abs(value) < 0.05) return 'Flat';
  return `${value > 0 ? '↑ +' : '↓ '}${value.toFixed(1)}`;
}

export default async function SkateStatsPage() {
  const { user } = await validateRequest();
  if (!user) redirect('/login?next=/skate/stats');

  const tricks = await prisma.skateTrick.findMany({
    where: { userId: user.id },
    select: {
      id: true,
      name: true,
      attempts: {
        orderBy: { attemptedAt: 'desc' },
        select: {
          result: true,
          resultScore: true,
          speedScore: true,
          attemptedAt: true,
        },
      },
    },
  });

  const rows = tricks
    .map((trick) => ({
      id: trick.id,
      name: trick.name,
      stats: calculateTrickStats(trick.attempts),
    }))
    .sort(
      (a, b) =>
        b.stats.attempts - a.stats.attempts || a.name.localeCompare(b.name)
    );

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-2xl font-bold">Trick stats</h1>
        <p className="mt-1 text-sm text-gray-600">
          Trend compares the last 7 days with the previous 7 days.
        </p>
      </div>

      {rows.every((row) => row.stats.attempts === 0) ? (
        <div className="rounded-lg border border-gray-300 bg-white p-6 text-gray-600 shadow-sm">
          Log some attempts to start seeing progression stats.
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-gray-300 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-[980px] w-full text-left text-sm">
              <thead className="border-b border-gray-300 bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                <tr>
                  <th className="sticky left-0 bg-gray-50 px-4 py-3">Trick</th>
                  <th className="px-3 py-3">Attempts</th>
                  <th className="px-3 py-3">Lands</th>
                  <th className="px-3 py-3">Land %</th>
                  <th className="px-3 py-3">Avg result</th>
                  <th className="px-3 py-3">Landed clean</th>
                  <th className="px-3 py-3">Fine+ %</th>
                  <th className="px-3 py-3">Good+ %</th>
                  <th className="px-3 py-3">Avg speed</th>
                  <th className="px-3 py-3">Trend</th>
                  <th className="px-3 py-3">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {rows
                  .filter((row) => row.stats.attempts > 0)
                  .map(({ id, name, stats }) => (
                    <tr key={id} className="hover:bg-gray-50">
                      <th className="sticky left-0 bg-white px-4 py-3 font-semibold">
                        <Link
                          href={`/skate/stats/${id}`}
                          className="text-gray-950 underline-offset-4 hover:underline"
                        >
                          {name}
                        </Link>
                      </th>
                      <td className="px-3 py-3">{stats.attempts}</td>
                      <td className="px-3 py-3">{stats.lands}</td>
                      <td className="px-3 py-3">
                        {formatNumber(stats.landPercentage, '%')}
                      </td>
                      <td className="px-3 py-3">
                        {formatNumber(stats.averageResult)}
                      </td>
                      <td className="px-3 py-3">
                        {formatNumber(stats.averageLandedCleanliness)}
                      </td>
                      <td className="px-3 py-3">
                        {formatNumber(stats.fineOrBetterPercentage, '%')}
                      </td>
                      <td className="px-3 py-3">
                        {formatNumber(stats.goodOrBetterPercentage, '%')}
                      </td>
                      <td className="px-3 py-3">
                        {formatNumber(stats.averageSpeed)}
                      </td>
                      <td
                        className={`px-3 py-3 font-medium ${
                          stats.recentTrend !== null && stats.recentTrend > 0.05
                            ? 'text-green-700'
                            : stats.recentTrend !== null &&
                                stats.recentTrend < -0.05
                              ? 'text-red-700'
                              : 'text-gray-600'
                        }`}
                      >
                        {formatTrend(stats.recentTrend)}
                      </td>
                      <td className="px-3 py-3">
                        <Link
                          href={`/skate/stats/${id}`}
                          className="rounded border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100"
                        >
                          Details
                        </Link>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
