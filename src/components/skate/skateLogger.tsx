'use client';

import type { SkateResult } from '@prisma/client';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import {
  createAttempt,
  createTrick,
  endSession,
  startSession,
} from '@/app/(pages)/skate/actions';
import { RESULT_LABELS, SKATE_RESULTS } from '@/lib/skate/constants';

type Trick = { id: string; name: string };
type ActiveSession = { id: string; name: string; startedAt: string };
type RecentAttempt = {
  id: string;
  result: SkateResult;
  resultScore: number;
  speedScore: number;
  notes: string | null;
  attemptedAt: string;
  trick: Trick;
  session: { id: string; name: string } | null;
  status: 'pending' | 'saved' | 'failed';
};

const RESULT_ROWS: SkateResult[][] = [
  ['DID_NOT_LAND', 'STOMPED'],
  ['LANDED_GROSS', 'LANDED_SLOPPY', 'LANDED_FINE'],
  ['LANDED_GOOD', 'LANDED_BUTTERY'],
];

export default function SkateLogger({
  userId,
  initialTricks,
  initialAttempts,
  initialSession,
}: {
  userId: string;
  initialTricks: Trick[];
  initialAttempts: RecentAttempt[];
  initialSession: ActiveSession | null;
}) {
  const storageKey = `ozskate:tracker-selection:${userId}`;
  const [tricks, setTricks] = useState(initialTricks);
  const [selectedTrickId, setSelectedTrickId] = useState(
    initialTricks[0]?.id ?? ''
  );
  const [speedScore, setSpeedScore] = useState(3);
  const [notes, setNotes] = useState('');
  const [newTrickName, setNewTrickName] = useState('');
  const [attempts, setAttempts] = useState(initialAttempts);
  const [session, setSession] = useState(initialSession);
  const [sessionName, setSessionName] = useState('');
  const [isAddingTrick, setIsAddingTrick] = useState(false);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [trickBusy, setTrickBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(storageKey);
      if (!stored) return;
      const selection = JSON.parse(stored) as {
        trickId?: string;
        speedScore?: number;
      };
      if (tricks.some((trick) => trick.id === selection.trickId)) {
        setSelectedTrickId(selection.trickId ?? selectedTrickId);
      }
      if (
        Number.isInteger(selection.speedScore) &&
        Number(selection.speedScore) >= 1 &&
        Number(selection.speedScore) <= 5
      ) {
        setSpeedScore(Number(selection.speedScore));
      }
    } catch {
      // Ignore unavailable or malformed browser storage.
    }
    // Initial restoration should only run for this user/trick payload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    if (!selectedTrickId) return;
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({ trickId: selectedTrickId, speedScore })
      );
    } catch {
      // Logging still works when browser storage is unavailable.
    }
  }, [selectedTrickId, speedScore, storageKey]);

  async function saveAttempt(
    tempId: string,
    trick: Trick,
    result: SkateResult,
    attemptSpeed: number,
    attemptNotes: string
  ) {
    try {
      const saved = await createAttempt(
        trick.id,
        result,
        attemptSpeed,
        attemptNotes
      );
      setAttempts((current) =>
        current.map((attempt) =>
          attempt.id === tempId
            ? { ...saved, status: 'saved' as const }
            : attempt
        )
      );
      setMessage('Saved');
      window.setTimeout(() => setMessage(''), 800);
    } catch {
      setAttempts((current) =>
        current.map((attempt) =>
          attempt.id === tempId ? { ...attempt, status: 'failed' } : attempt
        )
      );
      setMessage('Save failed — tap retry');
    }
  }

  function logResult(result: SkateResult) {
    const trick = tricks.find((item) => item.id === selectedTrickId);
    if (!trick) {
      setMessage('Choose a trick first');
      return;
    }

    const resultScore =
      SKATE_RESULTS.find((item) => item.result === result)?.score ?? 0;
    const tempId = `pending-${crypto.randomUUID()}`;
    const attemptNotes = notes;
    const optimistic: RecentAttempt = {
      id: tempId,
      result,
      resultScore,
      speedScore,
      notes: attemptNotes.trim() || null,
      attemptedAt: new Date().toISOString(),
      trick,
      session,
      status: 'pending',
    };

    setAttempts((current) => [optimistic, ...current].slice(0, 12));
    setNotes('');
    void saveAttempt(tempId, trick, result, speedScore, attemptNotes);
  }

  function retryAttempt(attempt: RecentAttempt) {
    setAttempts((current) =>
      current.map((item) =>
        item.id === attempt.id ? { ...item, status: 'pending' } : item
      )
    );
    void saveAttempt(
      attempt.id,
      attempt.trick,
      attempt.result,
      attempt.speedScore,
      attempt.notes ?? ''
    );
  }

  async function addTrick(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const name = newTrickName.trim();
    if (!name) return;

    const existingTrick = tricks.find(
      (trick) =>
        trick.name.toLocaleLowerCase('en-AU') ===
        name.toLocaleLowerCase('en-AU')
    );
    if (existingTrick) {
      setSelectedTrickId(existingTrick.id);
      setNewTrickName('');
      setIsAddingTrick(false);
      return;
    }

    setTrickBusy(true);
    setMessage('');
    try {
      const trick = await createTrick(name);
      setTricks((current) =>
        current.some((item) => item.id === trick.id)
          ? current
          : [...current, trick].sort((a, b) => a.name.localeCompare(b.name))
      );
      setSelectedTrickId(trick.id);
      setNewTrickName('');
      setIsAddingTrick(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not add trick');
    } finally {
      setTrickBusy(false);
    }
  }

  async function toggleSession() {
    setSessionBusy(true);
    setMessage('');
    try {
      if (session) {
        await endSession();
        setSession(null);
      } else {
        const started = await startSession(sessionName);
        setSession(started);
        setSessionName('');
      }
    } catch {
      setMessage('Could not update session');
    } finally {
      setSessionBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
              Session
            </p>
            <p className="font-medium">
              {session ? session.name : 'No active session'}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleSession}
            disabled={sessionBusy}
            className={`min-h-11 rounded border px-4 text-sm font-medium disabled:opacity-50 ${
              session
                ? 'border-red-300 text-red-700'
                : 'border-gray-400 bg-gray-900 text-white'
            }`}
          >
            {sessionBusy ? 'Working…' : session ? 'End session' : 'Start session'}
          </button>
        </div>
        {message && (
          <p className="mt-3 min-h-6 text-sm font-medium text-green-700" role="status">
            {message}
          </p>
        )}
        {!session && (
          <input
            value={sessionName}
            onChange={(event) => setSessionName(event.target.value)}
            maxLength={120}
            placeholder="Optional session name"
            className="mt-3 min-h-11 w-full rounded border border-gray-300 px-3 text-base"
          />
        )}
      </section>

      {!session ? (
        <section className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
          <p className="text-sm text-gray-600">
            Start a session to choose a trick and log attempts.
          </p>
        </section>
      ) : (
        <>
          <section className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
            <label
              htmlFor="trick-select"
              className="text-sm font-semibold text-gray-700"
            >
              Trick
            </label>
            <div className="mt-2 flex gap-2">
              <select
                id="trick-select"
                value={selectedTrickId}
                onChange={(event) => setSelectedTrickId(event.target.value)}
                className="min-h-12 flex-1 rounded border border-gray-400 bg-white px-3 text-lg outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="" disabled>
                  {tricks.length === 0 ? 'No tricks yet' : 'Choose a trick'}
                </option>
                {tricks.map((trick) => (
                  <option key={trick.id} value={trick.id}>
                    {trick.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setIsAddingTrick(true);
                  setMessage('');
                }}
                disabled={trickBusy || isAddingTrick}
                className="min-h-12 rounded border border-green-600 bg-green-50 px-4 text-sm font-medium text-green-800 disabled:opacity-50"
              >
                + Add
              </button>
            </div>
            {isAddingTrick && (
              <form onSubmit={addTrick} className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  value={newTrickName}
                  onChange={(event) => setNewTrickName(event.target.value)}
                  maxLength={80}
                  placeholder="New trick name"
                  autoComplete="off"
                  className="min-h-11 flex-1 rounded border border-gray-300 px-3 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                <button
                  type="submit"
                  disabled={!newTrickName.trim() || trickBusy}
                  className="min-h-11 rounded border border-gray-900 bg-gray-900 px-4 text-sm font-medium text-white disabled:opacity-50"
                >
                  {trickBusy ? 'Saving…' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingTrick(false);
                    setNewTrickName('');
                  }}
                  disabled={trickBusy}
                  className="min-h-11 rounded border border-gray-300 px-4 text-sm font-medium text-gray-700 disabled:opacity-50"
                >
                  Cancel
                </button>
              </form>
            )}
          </section>

          <section className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-semibold">
                {tricks.find((trick) => trick.id === selectedTrickId)?.name ??
                  'Choose a trick'}
              </h1>
            </div>

            <fieldset className="mt-4">
              <legend className="text-sm font-semibold text-gray-700">Speed</legend>
              <div className="mt-2 grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    onClick={() => setSpeedScore(speed)}
                    className={`min-h-12 rounded border text-lg font-semibold ${
                      speedScore === speed
                        ? 'border-gray-900 bg-gray-900 text-white'
                        : 'border-gray-300 bg-white'
                    }`}
                    aria-pressed={speedScore === speed}
                  >
                    {speed}
                  </button>
                ))}
              </div>
            </fieldset>

            <label
              htmlFor="attempt-notes"
              className="mt-4 block text-sm font-semibold text-gray-700"
            >
              Notes <span className="font-normal text-gray-500">(optional)</span>
            </label>
            <input
              id="attempt-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={500}
              placeholder="Quick note"
              className="mt-2 min-h-11 w-full rounded border border-gray-300 px-3 text-base"
            />

            <div className="mt-4 space-y-2">
              {RESULT_ROWS.map((row) => (
                <div
                  key={row.join('-')}
                  className={`grid gap-2 ${
                    row.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
                  }`}
                >
                  {row.map((result) => {
                    const option = SKATE_RESULTS.find(
                      (item) => item.result === result
                    );
                    if (!option) return null;

                    return (
                      <button
                        key={option.result}
                        type="button"
                        onClick={() => logResult(option.result)}
                        className={`min-h-20 touch-manipulation rounded-lg border-2 px-2 text-left active:scale-[0.98] ${
                          option.score === 0
                            ? 'border-red-400 bg-red-50'
                            : option.score >= 4
                              ? 'border-green-500 bg-green-50'
                              : 'border-blue-300 bg-blue-50'
                        }`}
                      >
                        <span className="block text-2xl font-bold">
                          {option.score}
                        </span>
                        <span className="text-sm font-medium">
                          {option.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
            <h2 className="font-semibold">Recent attempts</h2>
            {attempts.length === 0 ? (
              <p className="mt-3 text-sm text-gray-500">
                Your latest attempts will appear here.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-gray-200">
                {attempts.map((attempt) => (
                  <li
                    key={attempt.id}
                    className="flex min-h-14 items-center justify-between gap-3 py-2"
                  >
                    <div>
                      <p className="font-medium">
                        {attempt.trick.name} · {RESULT_LABELS[attempt.result]}
                      </p>
                      <p className="text-xs text-gray-500">
                        Speed {attempt.speedScore} ·{' '}
                        {new Intl.DateTimeFormat('en-AU', {
                          hour: 'numeric',
                          minute: '2-digit',
                        }).format(new Date(attempt.attemptedAt))}
                      </p>
                    </div>
                    {attempt.status === 'failed' ? (
                      <button
                        type="button"
                        onClick={() => retryAttempt(attempt)}
                        className="min-h-10 rounded border border-red-400 px-3 text-sm font-medium text-red-700"
                      >
                        Retry
                      </button>
                    ) : (
                      <span
                        className={`text-xs font-medium ${
                          attempt.status === 'pending'
                            ? 'text-amber-700'
                            : 'text-green-700'
                        }`}
                      >
                        {attempt.status === 'pending' ? 'Saving…' : 'Saved'}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
