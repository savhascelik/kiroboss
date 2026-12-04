import { describe, expect, it } from 'vitest';
import { RECORDER_REVISION, updateOfferKey } from './index.js';

describe('updateOfferKey', () => {
  it('joins the version and the recorder revision', () => {
    expect(RECORDER_REVISION).toBe(2);
    expect(updateOfferKey('1.0.0', RECORDER_REVISION)).toBe('1.0.0+r2');
  });

  it('differs between revisions of the same version', () => {
    expect(updateOfferKey('1.0.0', 1)).not.toBe(updateOfferKey('1.0.0', 2));
    expect(updateOfferKey('1.0.0', 2)).not.toBe('1.0.0');
  });
});
