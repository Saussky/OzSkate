import type { SkateResult } from '@prisma/client';

export const STARTER_TRICKS = [
  'Kickflip',
  'Heelflip',
  'Fakie flip',
  'Nollie flip',
  'FS 180',
  'BS 180',
  'Pop shove-it',
  'Tre flip',
] as const;

export const SKATE_RESULTS: {
  result: SkateResult;
  score: number;
  label: string;
  shortLabel: string;
}[] = [
  {
    result: 'DID_NOT_LAND',
    score: 0,
    label: 'Miss',
    shortLabel: 'Miss',
  },
  {
    result: 'STOMPED',
    score: 0,
    label: 'Stomped',
    shortLabel: 'Stomped',
  },
  {
    result: 'LANDED_GROSS',
    score: 1,
    label: 'Gross',
    shortLabel: 'Gross',
  },
  {
    result: 'LANDED_SLOPPY',
    score: 2,
    label: 'Sloppy',
    shortLabel: 'Sloppy',
  },
  {
    result: 'LANDED_FINE',
    score: 3,
    label: 'Fine',
    shortLabel: 'Fine',
  },
  {
    result: 'LANDED_GOOD',
    score: 4,
    label: 'Good',
    shortLabel: 'Good',
  },
  {
    result: 'LANDED_BUTTERY',
    score: 5,
    label: 'Buttery',
    shortLabel: 'Buttery',
  },
];

export const RESULT_LABELS = Object.fromEntries(
  SKATE_RESULTS.map(({ result, label }) => [result, label])
) as Record<SkateResult, string>;

export const LANDED_RESULTS = new Set<SkateResult>(
  SKATE_RESULTS.filter(
    ({ result }) => result !== 'DID_NOT_LAND' && result !== 'STOMPED'
  ).map(({ result }) => result)
);
