'use server';

import { Prisma, type SkateResult } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { validateRequest } from '@/lib/cookies';
import { prisma } from '@/lib/prisma';
import {
  cleanTrickName,
  normalizeTrickName,
  resultScoreFor,
} from '@/lib/skate/domain';

const MAX_NOTES_LENGTH = 500;
const MAX_TRICK_NAME_LENGTH = 80;
const MAX_SESSION_NAME_LENGTH = 120;

async function requireUser() {
  const { user } = await validateRequest();
  if (!user) throw new Error('Not authenticated');
  return user;
}

function cleanOptionalText(value: string | undefined, maxLength: number) {
  const cleaned = value?.trim();
  if (!cleaned) return null;
  if (cleaned.length > maxLength) {
    throw new Error(`Text must be ${maxLength} characters or fewer`);
  }
  return cleaned;
}

export async function createAttempt(
  trickId: string,
  result: SkateResult,
  speedScore: number,
  notes?: string
) {
  const user = await requireUser();
  if (!Number.isInteger(speedScore) || speedScore < 1 || speedScore > 5) {
    throw new Error('Speed must be between 1 and 5');
  }

  const [trick, openSession] = await Promise.all([
    prisma.skateTrick.findFirst({
      where: { id: trickId, userId: user.id },
      select: { id: true, name: true },
    }),
    prisma.skateSession.findFirst({
      where: { userId: user.id, endedAt: null },
      select: { id: true, name: true },
    }),
  ]);

  if (!trick) throw new Error('Trick not found');
  if (!openSession) throw new Error('Start a session before logging attempts');

  const attempt = await prisma.skateAttempt.create({
    data: {
      userId: user.id,
      trickId: trick.id,
      sessionId: openSession?.id,
      result,
      resultScore: resultScoreFor(result),
      speedScore,
      notes: cleanOptionalText(notes, MAX_NOTES_LENGTH),
    },
    select: {
      id: true,
      result: true,
      resultScore: true,
      speedScore: true,
      notes: true,
      attemptedAt: true,
    },
  });

  return {
    ...attempt,
    attemptedAt: attempt.attemptedAt.toISOString(),
    trick,
    session: openSession ?? null,
  };
}

export async function createTrick(name: string) {
  const user = await requireUser();
  const cleanedName = cleanTrickName(name);
  if (!cleanedName || cleanedName.length > MAX_TRICK_NAME_LENGTH) {
    throw new Error(`Trick name must be 1–${MAX_TRICK_NAME_LENGTH} characters`);
  }

  const trick = await prisma.skateTrick.upsert({
    where: {
      userId_normalizedName: {
        userId: user.id,
        normalizedName: normalizeTrickName(cleanedName),
      },
    },
    update: {},
    create: {
      userId: user.id,
      name: cleanedName,
      normalizedName: normalizeTrickName(cleanedName),
    },
    select: { id: true, name: true },
  });

  revalidatePath('/skate');
  return trick;
}

export async function startSession(name?: string) {
  const user = await requireUser();
  const existing = await prisma.skateSession.findFirst({
    where: { userId: user.id, endedAt: null },
    select: { id: true, name: true, startedAt: true },
  });
  if (existing) {
    return { ...existing, startedAt: existing.startedAt.toISOString() };
  }

  const suppliedName = cleanOptionalText(name, MAX_SESSION_NAME_LENGTH);
  const sessionName =
    suppliedName ??
    `Skate ${new Intl.DateTimeFormat('en-AU', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Australia/Melbourne',
    }).format(new Date())}`;

  try {
    const session = await prisma.skateSession.create({
      data: { userId: user.id, name: sessionName },
      select: { id: true, name: true, startedAt: true },
    });
    revalidatePath('/skate');
    return { ...session, startedAt: session.startedAt.toISOString() };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const openSession = await prisma.skateSession.findFirstOrThrow({
        where: { userId: user.id, endedAt: null },
        select: { id: true, name: true, startedAt: true },
      });
      return {
        ...openSession,
        startedAt: openSession.startedAt.toISOString(),
      };
    }
    throw error;
  }
}

export async function endSession() {
  const user = await requireUser();
  const openSession = await prisma.skateSession.findFirst({
    where: { userId: user.id, endedAt: null },
    select: { id: true },
  });
  if (!openSession) return null;

  const session = await prisma.skateSession.update({
    where: { id: openSession.id },
    data: { endedAt: new Date() },
    select: { id: true, endedAt: true },
  });
  revalidatePath('/skate');
  return {
    id: session.id,
    endedAt: session.endedAt?.toISOString() ?? null,
  };
}

export async function deleteAttempt(attemptId: string) {
  const user = await requireUser();
  const result = await prisma.skateAttempt.deleteMany({
    where: { id: attemptId, userId: user.id },
  });
  if (result.count === 0) throw new Error('Attempt not found');

  revalidatePath('/skate');
  revalidatePath('/skate/history');
  revalidatePath('/skate/stats');
  return { id: attemptId };
}
