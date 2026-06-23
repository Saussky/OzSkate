import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { validateRequest } from '@/lib/cookies';
import { prisma } from '@/lib/prisma';
import HistoryList from '@/components/skate/historyList';

export const metadata: Metadata = {
  title: 'History',
};

const PAGE_SIZE = 50;

export default async function SkateHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { user } = await validateRequest();
  if (!user) redirect('/login?next=/skate/history');

  const requestedPage = Number((await searchParams).page ?? 1);
  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const [attempts, total] = await Promise.all([
    prisma.skateAttempt.findMany({
      where: { userId: user.id },
      orderBy: { attemptedAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        result: true,
        speedScore: true,
        notes: true,
        attemptedAt: true,
        trick: { select: { name: true } },
        session: { select: { name: true } },
      },
    }),
    prisma.skateAttempt.count({ where: { userId: user.id } }),
  ]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-2xl font-bold">Attempt history</h1>
        <p className="mt-1 text-sm text-gray-600">
          {total} {total === 1 ? 'attempt' : 'attempts'}
        </p>
      </div>

      <HistoryList
        attempts={attempts.map((attempt) => ({
          ...attempt,
          attemptedAt: attempt.attemptedAt.toISOString(),
        }))}
      />

      {pageCount > 1 && (
        <nav
          className="mt-4 flex items-center justify-between"
          aria-label="History pages"
        >
          {page > 1 ? (
            <Link
              href={`/skate/history?page=${page - 1}`}
              className="rounded border border-gray-400 bg-white px-4 py-2 text-sm"
            >
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-gray-600">
            Page {page} of {pageCount}
          </span>
          {page < pageCount ? (
            <Link
              href={`/skate/history?page=${page + 1}`}
              className="rounded border border-gray-400 bg-white px-4 py-2 text-sm"
            >
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
