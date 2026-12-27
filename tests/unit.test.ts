import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import {
  app,
  recordUsage,
  sanitizePromptFields,
  timingSafeMatch,
  validCovenant,
  validNode,
} from '../server.ts';

const VALID_COVENANT = {
  name: 'Covenant Alpha',
  domain: 'Healthcare',
  targetModel: 'FedResNet',
  aggregationAlgorithm: 'Multi-Krum',
  valuationMetric: 'Data-Shapley',
  rewardPool: 10000,
  epsilonDP: 1.5,
  minStake: 500,
  slashingPenaltyPercent: 35,
};

const HONEST_NODE = {
  id: 'node-1',
  name: 'Hospital A',
  institution: 'MedNet',
  status: 'Verified',
  cosineSimilarity: 0.85,
  gradientNorm: 2.1,
  marginalLossReduction: 0.04,
  stakeAmount: 1000,
};

describe('Izzies-world- arbiter validation & helpers', () => {
  it('validCovenant enforces schema, bounds, and algorithm/metric allowlists', () => {
    assert.equal(validCovenant(VALID_COVENANT), true);
    assert.equal(validCovenant({ ...VALID_COVENANT, slashingPenaltyPercent: 150 }), false);
    assert.equal(validCovenant({ ...VALID_COVENANT, aggregationAlgorithm: 'UnknownAlg' }), false);
    assert.equal(validCovenant({ ...VALID_COVENANT, minStake: -1 }), false);
  });

  it('validNode enforces cosine similarity [-1, 1] and status allowlist', () => {
    assert.equal(validNode(HONEST_NODE), true);
    assert.equal(validNode({ ...HONEST_NODE, cosineSimilarity: 1.5 }), false);
    assert.equal(validNode({ ...HONEST_NODE, status: 'ArbitraryStatus' }), false);
  });

  it('sanitizePromptFields strips newlines and truncates long strings', () => {
    const clean = sanitizePromptFields({
      name: 'Line1\nLine2\r\nLine3',
      long: 'a'.repeat(700),
      num: 42,
    });
    assert.equal(clean.name, 'Line1 Line2  Line3');
    assert.equal((clean.long as string).length, 500);
    assert.equal(clean.num, 42);
  });

  it('timingSafeMatch & recordUsage behave accurately', () => {
    assert.equal(timingSafeMatch('abc', 'abc'), true);
    assert.equal(timingSafeMatch('abc', 'abd'), false);
    assert.equal(timingSafeMatch('abc', 'abcd'), false);

    const usage = recordUsage({
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 25, totalTokenCount: 35 },
    } as any);
    assert.equal(usage.promptTokens, 10);
    assert.equal(usage.outputTokens, 25);
    assert.equal(usage.totalTokens, 35);
  });

  it('serves /api/health, /api/arbiter/audit, and deterministic /api/arbiter/resolve-dispute rulings', async () => {
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
      s.once('error', reject);
    });
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);
      assert.equal((await health.json()).status, 'ok');

      const badAudit = await fetch(`${base}/api/arbiter/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ covenant: { name: 'incomplete' } }),
      });
      assert.equal(badAudit.status, 400);

      const goodAudit = await fetch(`${base}/api/arbiter/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ covenant: VALID_COVENANT, attackScenario: 'label-flip' }),
      });
      assert.equal(goodAudit.status, 200);
      const auditBody = await goodAudit.json();
      assert.equal(auditBody.success, true);
      assert.ok(auditBody.audit.verdict);

      // Byzantine poisoning node -> SLASH_AND_EJECT
      const slashRes = await fetch(`${base}/api/arbiter/resolve-dispute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          node: { ...HONEST_NODE, cosineSimilarity: -0.75, gradientNorm: 14.2 },
          covenant: VALID_COVENANT,
        }),
      });
      assert.equal(slashRes.status, 200);
      const slashBody = await slashRes.json();
      assert.equal(slashBody.ruling.ruling, 'SLASH_AND_EJECT');
      assert.equal(slashBody.ruling.slashedAmount, 350);

      // Honest node -> BENIGN_VARIATION_ACCEPT
      const acceptRes = await fetch(`${base}/api/arbiter/resolve-dispute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ node: HONEST_NODE, covenant: VALID_COVENANT }),
      });
      assert.equal(acceptRes.status, 200);
      const acceptBody = await acceptRes.json();
      assert.equal(acceptBody.ruling.ruling, 'BENIGN_VARIATION_ACCEPT');
      assert.equal(acceptBody.ruling.slashedAmount, 0);

      const missing = await fetch(`${base}/api/does-not-exist`);
      assert.equal(missing.status, 404);
      assert.equal(missing.headers.get('content-type')?.includes('application/json'), true);
      assert.equal((await missing.json()).error, 'Not found');

      const malformed = await fetch(`${base}/api/arbiter/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not json',
      });
      assert.equal(malformed.status, 400);
      assert.equal(malformed.headers.get('content-type')?.includes('application/json'), true);
      const malformedBody = await malformed.json();
      assert.equal(malformedBody.error, 'Invalid JSON payload');
      assert.equal(JSON.stringify(malformedBody).includes('SyntaxError'), false);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });
});
