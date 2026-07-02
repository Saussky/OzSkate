import { redirect } from 'next/navigation';
import { validateRequest } from '@/lib/cookies';
import { prisma } from '@/lib/prisma';
import SkateLogger from '@/components/skate/skateLogger';

export default async function SkatePage() {
  const { user } = await validateRequest();
  if (!user) redirect('/login?next=/skate');

  const [tricks, openSession] = await Promise.all([
    prisma.skateTrick.findMany({
      where: { userId: user.id },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
    prisma.skateSession.findFirst({
      where: { userId: user.id, endedAt: null },
      select: { id: true, name: true, startedAt: true },
    }),
  ]);
  const sessionAttempts = openSession
    ? await prisma.skateAttempt.findMany({
        where: { userId: user.id, sessionId: openSession.id },
        select: { trickId: true, result: true },
      })
    : [];

  return (
    <SkateLogger
      userId={user.id}
      initialTricks={tricks}
      initialSessionAttempts={sessionAttempts}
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
