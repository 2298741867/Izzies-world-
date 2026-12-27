import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { differentialPrivacySigma, formatDifferentialPrivacySigma } from '../src/utils/privacy.ts';

describe('differential privacy sigma', () => {
  it('matches the Gaussian mechanism scale for a valid epsilon', () => {
    const sigma = differentialPrivacySigma(0.8);
    assert.ok(sigma !== null);
    assert.equal(Number(sigma.toFixed(3)), 6.056);
  });

  it('does not return Infinity when epsilon is zero or invalid', () => {
    assert.equal(differentialPrivacySigma(0), null);
    assert.equal(differentialPrivacySigma(-1), null);
    assert.equal(differentialPrivacySigma(Number.NaN), null);
    assert.equal(formatDifferentialPrivacySigma(0), 'n/a');
  });
});
