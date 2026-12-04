/**
 * Recorder revision. Bumped whenever the recorder records something new, so an
 * installed older recorder gets one fresh update offer even at the same version.
 * Revision 2 adds the shell pass/fail outcome.
 */
export const RECORDER_REVISION = 2;

/** Key stored for the one-time update offer: extension version plus recorder revision. */
export function updateOfferKey(version: string, revision: number): string {
  return `${version}+r${revision}`;
}
