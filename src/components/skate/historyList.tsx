'use client';

import type { SkateResult } from '@prisma/client';
import { useState } from 'react';
import { deleteAttempt } from '@/app/(pages)/skate/actions';
import { RESULT_LABELS } from '@/lib/skate/constants';

type HistoryAttempt = {
  id: string;
  result: SkateResult;
  speedScore: number;
  notes: string | null;
  attemptedAt: string;
  trick: { name: string };
  session: { name: string } | null;
};

export default function HistoryList({
  attempts: initialAttempts,
}: {
  attempts: HistoryAttempt[];
}) {
  const [attempts, setAttempts] = useState(initialAttempts);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function removeAttempt(attempt: HistoryAttempt) {
    if (
      !window.confirm(
        `Delete this ${attempt.trick.name} ${RESULT_LABELS[
          attempt.result
        ].toLocaleLowerCase('en-AU')} attempt?`
      )
    ) {
      return;
    }

    setDeletingId(attempt.id);
    setError('');
    try {
      await deleteAttempt(attempt.id);
      setAttempts((current) =>
        current.filter((item) => item.id !== attempt.id)
      );
    } catch {
      setError('Could not delete the attempt.');
    } finally {
      setDeletingId(null);
    }
  }

  if (attempts.length === 0) {
    return (
      <div className="rounded-lg border border-gray-300 bg-white p-6 text-gray-600 shadow-sm">
        No attempts recorded yet.
      </div>
    );
  }

  return (
    <>
      {error && (
        <p
          className="mb-3 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800"
          role="alert"
        >
          {error}
        </p>
      )}
      <ul className="divide-y divide-gray-200 overflow-hidden rounded-lg border border-gray-300 bg-white shadow-sm">
        {attempts.map((attempt) => (
          <li
            key={attempt.id}
            className="flex items-start justify-between gap-3 p-4"
          >
            <div className="min-w-0">
              <p className="font-semibold">
                {attempt.trick.name} · {RESULT_LABELS[attempt.result]}
              </p>
              <p className="mt-1 text-sm text-gray-600">
                Speed {attempt.speedScore}
                {attempt.session ? ` · ${attempt.session.name}` : ''}
              </p>
              <time
                dateTime={attempt.attemptedAt}
                className="mt-1 block text-xs text-gray-500"
                suppressHydrationWarning
              >
                {new Intl.DateTimeFormat('en-AU', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(new Date(attempt.attemptedAt))}
              </time>
              {attempt.notes && (
                <p className="mt-2 break-words text-sm text-gray-700">
                  {attempt.notes}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => removeAttempt(attempt)}
              disabled={deletingId === attempt.id}
              className="min-h-10 flex-none rounded border border-red-300 px-3 text-sm font-medium text-red-700 disabled:opacity-50"
            >
              {deletingId === attempt.id ? 'Deleting…' : 'Delete'}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
