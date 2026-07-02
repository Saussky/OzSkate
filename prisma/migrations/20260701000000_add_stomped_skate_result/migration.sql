-- Add a non-landed outcome for attempts where both feet touch down
-- but the skater does not roll away.
ALTER TYPE "SkateResult" ADD VALUE IF NOT EXISTS 'STOMPED' AFTER 'DID_NOT_LAND';
