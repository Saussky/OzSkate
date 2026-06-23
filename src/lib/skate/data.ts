import { prisma } from '@/lib/prisma';
import { STARTER_TRICKS } from './constants';
import { normalizeTrickName } from './domain';

export async function ensureStarterTricks(userId: string) {
  await prisma.skateTrick.createMany({
    data: STARTER_TRICKS.map((name) => ({
      userId,
      name,
      normalizedName: normalizeTrickName(name),
    })),
    skipDuplicates: true,
  });
}
