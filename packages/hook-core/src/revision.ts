/**
 * Recorder revision. Bumped whenever the recorder records something new, so an
 * installed older recorder gets one fresh update offer even at the same version.
 * Revision 2 adds the shell pass/fail outcome. Revision 3 adds live provisional
 * write lines inside git repositories, trued up by the git worker at Stop.
 */
export const RECORDER_REVISION = 3;

/** Key stored for the one-time update offer: extension version plus recorder revision. */
export function updateOfferKey(version: string, revision: number): string {
  return `${version}+r${revision}`;
}
