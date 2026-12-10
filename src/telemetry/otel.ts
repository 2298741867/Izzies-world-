// SPDX-License-Identifier: Apache-2.0
// OpenTelemetry-compatible W3C Trace Context & OTLP/HTTP JSON Telemetry module

export interface OtelAttributeValue {
  stringValue?: string;
  intValue?: string;
  doubleValue?: number;
  boolValue?: boolean;
}

export interface OtelAttribute {
  key: string;
  value: OtelAttributeValue;
}

export interface OtelSpanEvent {
  timeUnixNano: string;
  name: string;
  attributes: OtelAttribute[];
}

export interface OtelSpanRecord {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: number;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes: OtelAttribute[];
  events: OtelSpanEvent[];
  status: { code: number; message?: string };
}

export interface OtelMetricRecord {
  name: string;
  value: number;
  unit: string;
  timestamp: string;
  attributes: Record<string, string | number | boolean>;
}

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

function nowUnixNano(): string {
  return `${BigInt(Date.now()) * 1_000_000n}`;
}

function toOtelAttributes(attrs: Record<string, string | number | boolean> = {}): OtelAttribute[] {
  return Object.entries(attrs).map(([key, val]) => {
    if (typeof val === "boolean") return { key, value: { boolValue: val } };
    if (typeof val === "number") {
      return Number.isInteger(val)
        ? { key, value: { intValue: String(val) } }
        : { key, value: { doubleValue: val } };
    }
    return { key, value: { stringValue: String(val) } };
  });
}

export class CovenantTelemetry {
  readonly serviceName: string;
  readonly serviceVersion: string;
  readonly otlpEndpoint: string;
  readonly spans: OtelSpanRecord[] = [];
  readonly metrics: OtelMetricRecord[] = [];
  private activeTraceId: string = randomHex(16);

  constructor(serviceName: string, serviceVersion = "1.0.0", otlpEndpoint = "") {
    this.serviceName = serviceName;
    this.serviceVersion = serviceVersion;
    this.otlpEndpoint = otlpEndpoint;
  }

  getTraceparent(spanId?: string): string {
    return `00-${this.activeTraceId}-${spanId || randomHex(8)}-01`;
  }

  startSpan(
    name: string,
    attributes: Record<string, string | number | boolean> = {},
    parentSpanId?: string
  ) {
    const traceId = this.activeTraceId;
    const spanId = randomHex(8);
    const startTimeUnixNano = nowUnixNano();
    const events: OtelSpanEvent[] = [];
    const spanAttrs = toOtelAttributes(attributes);

    return {
      traceId,
      spanId,
      traceparent: `00-${traceId}-${spanId}-01`,
      addEvent: (eventName: string, eventAttrs: Record<string, string | number | boolean> = {}) => {
        events.push({
          timeUnixNano: nowUnixNano(),
          name: eventName,
          attributes: toOtelAttributes(eventAttrs),
        });
      },
      end: (status: { ok: boolean; message?: string } = { ok: true }): OtelSpanRecord => {
        const record: OtelSpanRecord = {
          traceId,
          spanId,
          parentSpanId,
          name,
          kind: 1,
          startTimeUnixNano,
          endTimeUnixNano: nowUnixNano(),
          attributes: spanAttrs,
          events,
          status: { code: status.ok ? 1 : 2, message: status.message },
        };
        this.spans.push(record);
        if (this.spans.length > 200) this.spans.shift();
        return record;
      },
    };
  }

  recordMetric(
    name: string,
    value: number,
    unit = "1",
    attributes: Record<string, string | number | boolean> = {}
  ): OtelMetricRecord {
    const metric: OtelMetricRecord = {
      name,
      value,
      unit,
      timestamp: new Date().toISOString(),
      attributes,
    };
    this.metrics.push(metric);
    if (this.metrics.length > 200) this.metrics.shift();
    return metric;
  }

  toOtlpPayload() {
    return {
      resourceSpans: [
        {
          resource: {
            attributes: toOtelAttributes({
              "service.name": this.serviceName,
              "service.version": this.serviceVersion,
              "telemetry.sdk.name": "iz-covenant-otel",
              "telemetry.sdk.language": "webjs",
            }),
          },
          scopeSpans: [
            {
              scope: { name: this.serviceName, version: this.serviceVersion },
              spans: this.spans,
            },
          ],
        },
      ],
    };
  }

  async flush(): Promise<boolean> {
    if (!this.otlpEndpoint || this.spans.length === 0 || typeof fetch === "undefined") {
      return false;
    }
    try {
      const res = await fetch(this.otlpEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          traceparent: this.getTraceparent(),
        },
        body: JSON.stringify(this.toOtlpPayload()),
        keepalive: true,
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}

const otlpEndpoint =
  typeof import.meta !== "undefined" && (import.meta as unknown as { env?: Record<string, string> }).env
    ? (import.meta as unknown as { env: Record<string, string> }).env.VITE_OTEL_EXPORTER_OTLP_ENDPOINT || ""
    : "";

export const telemetry = new CovenantTelemetry("izzies-world-federated-covenant", "1.0.0", otlpEndpoint);

export function initBrowserTelemetry(): CovenantTelemetry {
  if (typeof window === "undefined") return telemetry;

  const bootSpan = telemetry.startSpan("app.bootstrap", {
    "url.full": window.location.href,
    "browser.origin_trial_present": Boolean(document.querySelector('meta[http-equiv="origin-trial"]')),
  });

  window.addEventListener("error", (event) => {
    const errSpan = telemetry.startSpan("window.error", {
      "exception.message": event.message || "Unknown error",
      "code.filepath": event.filename || "",
    });
    errSpan.end({ ok: false, message: event.message });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const msg = event.reason instanceof Error ? event.reason.message : String(event.reason);
    const errSpan = telemetry.startSpan("window.unhandledrejection", {
      "exception.message": msg,
    });
    errSpan.end({ ok: false, message: msg });
  });

  bootSpan.addEvent("dom.ready", {
    "document.title": document.title,
  });
  bootSpan.end({ ok: true });

  (window as unknown as Record<string, unknown>).__IZ_OTEL__ = telemetry;
  return telemetry;
}
