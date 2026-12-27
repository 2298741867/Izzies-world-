import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INITIAL_NODES } from '../src/utils/mockFederatedData.ts';
import {
  computeMonteCarloShapley,
  evaluateCoalitionUtility,
  filterByzantineGradients,
} from '../src/utils/shapley.ts';

describe('Shapley valuation and Byzantine filtering', () => {
  it('returns an empty result for an empty coalition instead of dividing by zero', () => {
    assert.deepEqual(computeMonteCarloShapley([], 10), {});
    assert.equal(evaluateCoalitionUtility([]), 0);
    assert.deepEqual(filterByzantineGradients([], 'Multi-Krum'), {
      acceptedNodes: [],
      flaggedNodes: [],
      slashedNodes: [],
      consensusCosineSim: 0,
    });
  });

  it('normalizes Monte Carlo Shapley shares to a total of 1', () => {
    const honest = INITIAL_NODES.filter((node) => !node.isAdversary);
    const results = computeMonteCarloShapley(honest, 40);
    const total = honest.reduce((sum, node) => sum + (results[node.id]?.shapleyValue || 0), 0);
    assert.ok(Math.abs(total - 1) < 0.02);
    for (const node of honest) {
      assert.ok((results[node.id]?.shapleyValue || 0) >= 0);
    }
  });

  it('slashes a label-flip adversary under Multi-Krum and flags a free-rider', () => {
    const adversary = {
      ...INITIAL_NODES[5],
      isAdversary: true,
      adversaryType: 'label-flip' as const,
      cosineSimilarity: -0.45,
      gradientNorm: 8.2,
    };
    const freeRider = {
      ...INITIAL_NODES[0],
      id: 'node-free-rider',
      isAdversary: true,
      adversaryType: 'free-rider' as const,
      cosineSimilarity: 0.05,
      gradientNorm: 0.02,
    };
    const honest = INITIAL_NODES.filter((node) => !node.isAdversary).slice(0, 3);
    const result = filterByzantineGradients([...honest, adversary, freeRider], 'Multi-Krum');
    assert.equal(result.slashedNodes.some((node) => node.id === adversary.id), true);
    assert.equal(result.flaggedNodes.some((node) => node.id === freeRider.id), true);
    assert.equal(result.acceptedNodes.every((node) => !node.isAdversary), true);
  });
});
