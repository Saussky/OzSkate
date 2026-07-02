import type { SkateResult } from '@prisma/client';
import { LANDED_RESULTS, SKATE_RESULTS } from './constants';

export type StatsAttempt = {
  result: SkateResult;
  resultScore: number;
  speedScore: number;
  attemptedAt: Date;
};

export type TrickStats = {
  attempts: number;
  lands: number;
  landPercentage: number | null;
  averageResult: number | null;
  averageLandedCleanliness: number | null;
  fineOrBetterPercentage: number | null;
  goodOrBetterPercentage: number | null;
  averageSpeed: number | null;
  recentTrend: number | null;
};

export function normalizeTrickName(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-AU');
}

export function cleanTrickName(name: string) {
  return name.trim().replace(/\s+/g, ' ');
}

export function resultScoreFor(result: SkateResult) {
  const option = SKATE_RESULTS.find((item) => item.result === result);
  if (!option) {
    throw new Error('Invalid skate result');
  }
  return option.score;
}

export function isLandedResult(result: SkateResult) {
  return LANDED_RESULTS.has(result);
}

function average(values: number[]) {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function percentage(count: number, total: number) {
  if (total === 0) return null;
  return (count / total) * 100;
}

export function calculateTrickStats(
  attempts: StatsAttempt[],
  now = new Date()
): TrickStats {
  const landed = attempts.filter((attempt) => isLandedResult(attempt.result));
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const currentStart = new Date(now.getTime() - sevenDaysMs);
  const previousStart = new Date(now.getTime() - sevenDaysMs * 2);
  const current = attempts.filter(
    (attempt) =>
      attempt.attemptedAt >= currentStart && attempt.attemptedAt <= now
  );
  const previous = attempts.filter(
    (attempt) =>
      attempt.attemptedAt >= previousStart &&
      attempt.attemptedAt < currentStart
  );
  const currentAverage = average(current.map((attempt) => attempt.resultScore));
  const previousAverage = average(
    previous.map((attempt) => attempt.resultScore)
  );

  return {
    attempts: attempts.length,
    lands: landed.length,
    landPercentage: percentage(landed.length, attempts.length),
    averageResult: average(attempts.map((attempt) => attempt.resultScore)),
    averageLandedCleanliness: average(
      landed.map((attempt) => attempt.resultScore)
    ),
    fineOrBetterPercentage: percentage(
      attempts.filter((attempt) => attempt.resultScore >= 3).length,
      attempts.length
    ),
    goodOrBetterPercentage: percentage(
      attempts.filter((attempt) => attempt.resultScore >= 4).length,
      attempts.length
    ),
    averageSpeed: average(attempts.map((attempt) => attempt.speedScore)),
    recentTrend:
      currentAverage === null || previousAverage === null
        ? null
        : currentAverage - previousAverage,
  };
}
