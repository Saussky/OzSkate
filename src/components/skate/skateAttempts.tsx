import type { SkateResult } from '@prisma/client';
import { RESULT_LABELS } from '@/lib/skate/constants';

const ATTEMPT_LIMIT = 100;

const LAND_COLOURS: Record<number, string> = {
  1: 'bg-red-500',
  2: 'bg-orange-500',
  3: 'bg-yellow-400',
  4: 'bg-lime-500',
  5: 'bg-green-600',
};

export type SkateAttemptDisplay = {
  id?: string;
  result: SkateResult;
  resultScore: number;
};

type SkateAttemptsProps = {
  attempts: SkateAttemptDisplay[];
  className?: string;
};

function AttemptIcon({ attempt }: { attempt: SkateAttemptDisplay }) {
  const label = RESULT_LABELS[attempt.result];

  if (attempt.result === 'DID_NOT_LAND' || attempt.result === 'STOMPED') {
    const colour =
      attempt.result === 'STOMPED' ? 'text-yellow-500' : 'text-red-600';

    return (
      <span
        aria-label={label}
        className={`flex size-6 items-center justify-center text-2xl font-bold leading-none ${colour}`}
        title={label}
      >
        ×
      </span>
    );
  }

  return (
    <span
      aria-label={`${label}, score ${attempt.resultScore}`}
      className={`block size-5 rounded-full ${
        LAND_COLOURS[attempt.resultScore] ?? 'bg-gray-400'
      }`}
      title={`${label} · score ${attempt.resultScore}`}
    />
  );
}

export default function SkateAttempts({
  attempts,
  className = '',
}: SkateAttemptsProps) {
  const visibleAttempts = attempts.slice(-ATTEMPT_LIMIT);

  return (
    <div
      aria-label="Up to the last 100 skate attempts"
      className={`grid grid-cols-10 items-center gap-2 ${className}`}
      role="list"
    >
      {visibleAttempts.map((attempt, index) => (
        <span
          className="flex size-6 items-center justify-center"
          key={attempt.id ?? `${attempt.result}-${index}`}
          role="listitem"
        >
          <AttemptIcon attempt={attempt} />
        </span>
      ))}
    </div>
  );
}
