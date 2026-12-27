import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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

async function waitForHealth(base: string, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch {
      // server still starting
    }
    await delay(150);
  }
  throw new Error(`Server did not become healthy at ${base}`);
}

describe('arbiter rate limiting', () => {
  it('enforces the per-IP cap and ignores spoofed X-Forwarded-For by default', async () => {
    const port = 34567;
    const child = spawn(path.join(ROOT, 'node_modules/.bin/tsx'), ['server.ts'], {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        GEMINI_API_KEY: '',
        ARBITER_RATE_LIMIT: '2',
        ARBITER_GLOBAL_RATE_LIMIT: '50',
        TRUST_PROXY: '',
        NODE_ENV: 'production',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';
    child.stdout?.on('data', (chunk) => {
      output += String(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      output += String(chunk);
    });

    try {
      const base = `http://127.0.0.1:${port}`;
      await waitForHealth(base);

      const postAudit = (headers: Record<string, string> = {}) =>
        fetch(`${base}/api/arbiter/audit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ covenant: VALID_COVENANT }),
        });

      assert.equal((await postAudit()).status, 200);
      assert.equal((await postAudit()).status, 200);
      const limited = await postAudit({ 'X-Forwarded-For': '203.0.113.10' });
      assert.equal(limited.status, 429);
    } catch (err) {
      throw new Error(`${err instanceof Error ? err.message : String(err)}\n${output}`);
    } finally {
      child.kill('SIGTERM');
      await delay(200);
      if (!child.killed) child.kill('SIGKILL');
    }
  });
});
