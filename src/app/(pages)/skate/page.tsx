import { redirect } from 'next/navigation';
import { validateRequest } from '@/lib/cookies';
import { prisma } from '@/lib/prisma';
import SkateLogger from '@/components/skate/skateLogger';

export default async function SkatePage() {
  const { user } = await validateRequest();
  if (!user) redirect('/login?next=/skate');

  const [tricks, recentAttempts, openSession] = await Promise.all([
    prisma.skateTrick.findMany({
      where: { userId: user.id },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
    prisma.skateAttempt.findMany({
      where: { userId: user.id },
      orderBy: { attemptedAt: 'desc' },
      take: 12,
      select: {
        id: true,
        result: true,
        resultScore: true,
        speedScore: true,
        notes: true,
        attemptedAt: true,
        trick: { select: { id: true, name: true } },
        session: { select: { id: true, name: true } },
      },
    }),
    prisma.skateSession.findFirst({
      where: { userId: user.id, endedAt: null },
      select: { id: true, name: true, startedAt: true },
    }),
  ]);

  return (
    <SkateLogger
      userId={user.id}
      initialTricks={tricks}
      initialAttempts={recentAttempts.map((attempt) => ({
        ...attempt,
        attemptedAt: attempt.attemptedAt.toISOString(),
        status: 'saved' as const,
      }))}
      initialSession={
        openSession
          ? {
              ...openSession,
              startedAt: openSession.startedAt.toISOString(),
            }
          : null
      }
    />
  );
}
