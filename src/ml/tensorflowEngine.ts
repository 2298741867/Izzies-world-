// SPDX-License-Identifier: Apache-2.0
// TensorFlow.js-compatible on-device ML scoring & telemetry anomaly inference engine

import { telemetry } from "../telemetry/otel";

export interface TelemetryFeatureVector {
  latencyMs: number;
  uptimePct: number;
  solarDriftDays: number;
  covenantSignals: number;
}

export interface TensorInferenceResult {
  backend: "tensorflowjs" | "deterministic-tensor-fallback";
  healthScore: number;
  anomalyProbability: number;
  status: "OPTIMAL" | "DEGRADED" | "ANOMALY";
  normalizedFeatures: number[];
  evaluatedAt: string;
}

interface TfModuleLike {
  tensor1d: (values: number[]) => {
    dispose: () => void;
    mul: (other: unknown) => { sum: () => { dataSync: () => Float32Array; dispose: () => void }; dispose: () => void };
  };
}

let cachedTf: TfModuleLike | null | undefined;

async function tryLoadTensorFlow(): Promise<TfModuleLike | null> {
  if (cachedTf !== undefined) return cachedTf;
  try {
    const moduleName = "@tensorflow/tfjs";
    const mod = (await import(/* @vite-ignore */ moduleName)) as unknown as TfModuleLike;
    cachedTf = typeof mod?.tensor1d === "function" ? mod : null;
  } catch {
    cachedTf = null;
  }
  return cachedTf;
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function normalizeFeatures(input: TelemetryFeatureVector): number[] {
  const latencyNorm = Math.max(0, Math.min(1, 1 - input.latencyMs / 2000));
  const uptimeNorm = Math.max(0, Math.min(1, input.uptimePct / 100));
  const driftNorm = Math.max(0, Math.min(1, 1 - Math.abs(input.solarDriftDays) / 14));
  const covenantNorm = Math.max(0, Math.min(1, input.covenantSignals / 9));
  return [latencyNorm, uptimeNorm, driftNorm, covenantNorm];
}

const WEIGHTS = [0.28, 0.37, 0.15, 0.2];
const BIAS = -0.35;

export async function scoreTelemetryHealth(
  input: TelemetryFeatureVector
): Promise<TensorInferenceResult> {
  const span = telemetry.startSpan("ml.tensorflow.inference", {
    "ml.model.name": "iz-covenant-telemetry-scorer-v1",
    "ml.input.latency_ms": input.latencyMs,
    "ml.input.uptime_pct": input.uptimePct,
  });

  const features = normalizeFeatures(input);
  const tf = await tryLoadTensorFlow();
  let linearScore = BIAS;
  let backend: TensorInferenceResult["backend"] = "deterministic-tensor-fallback";

  if (tf) {
    backend = "tensorflowjs";
    const x = tf.tensor1d(features);
    const w = tf.tensor1d(WEIGHTS);
    const prod = x.mul(w);
    const reduced = prod.sum();
    linearScore += Number(reduced.dataSync()[0] ?? 0);
    reduced.dispose();
    prod.dispose();
    w.dispose();
    x.dispose();
  } else {
    for (let i = 0; i < features.length; i++) {
      linearScore += features[i] * WEIGHTS[i];
    }
  }

  const healthScore = Number(sigmoid(linearScore * 4.2).toFixed(4));
  const anomalyProbability = Number((1 - healthScore).toFixed(4));
  const status: TensorInferenceResult["status"] =
    healthScore >= 0.72 ? "OPTIMAL" : healthScore >= 0.45 ? "DEGRADED" : "ANOMALY";

  telemetry.recordMetric("ml.telemetry.health_score", healthScore, "1", { backend, status });
  span.addEvent("inference.completed", { backend, healthScore, status });
  span.end({ ok: true });

  return {
    backend,
    healthScore,
    anomalyProbability,
    status,
    normalizedFeatures: features.map((n) => Number(n.toFixed(4))),
    evaluatedAt: new Date().toISOString(),
  };
}

export function initTensorFlowEngine(): void {
  if (typeof window === "undefined") return;
  const api = { scoreTelemetryHealth, normalizeFeatures };
  (window as unknown as Record<string, unknown>).__IZ_TF__ = api;
  void scoreTelemetryHealth({
    latencyMs: 120,
    uptimePct: 99.9,
    solarDriftDays: 0.25,
    covenantSignals: 9,
  });
}
