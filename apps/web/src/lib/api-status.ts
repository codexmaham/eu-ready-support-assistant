export type RequestIds = {
  health: string | null;
  ready: string | null;
  meta: string | null;
};

export type UpstreamStatus =
  | {
      state: "up";
      checkedAt: string;
      durationMs: number;
      health: Record<string, unknown>;
      ready: Record<string, unknown>;
      meta: Record<string, unknown>;
      requestIds: RequestIds;
    }
  | {
      state: "down";
      checkedAt: string;
      durationMs: number;
      message: string;
      healthStatus: number | null;
      readyStatus: number | null;
      metaStatus: number | null;
      requestIds: RequestIds;
      details: unknown;
    };

const emptyIds: RequestIds = { health: null, ready: null, meta: null };

function apiBaseUrl() {
  return (process.env.API_BASE_URL ?? "http://127.0.0.1:43110").replace(/\/$/, "");
}

async function readBody(response: Response) {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { raw: text };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Calls the Nest API from the Next.js server.
 * A result is "up" only when health, ready, and meta all return 200.
 */
export async function loadApiStatus(): Promise<UpstreamStatus> {
  const started = performance.now();
  const base = apiBaseUrl();
  const requestIds = { ...emptyIds };

  try {
    const [healthRes, readyRes, metaRes] = await Promise.all([
      fetch(`${base}/health`, { cache: "no-store", signal: AbortSignal.timeout(4000) }),
      fetch(`${base}/ready`, { cache: "no-store", signal: AbortSignal.timeout(4000) }),
      fetch(`${base}/v1/meta`, { cache: "no-store", signal: AbortSignal.timeout(4000) }),
    ]);

    requestIds.health = healthRes.headers.get("x-request-id");
    requestIds.ready = readyRes.headers.get("x-request-id");
    requestIds.meta = metaRes.headers.get("x-request-id");

    const [health, ready, meta] = await Promise.all([
      readBody(healthRes),
      readBody(readyRes),
      readBody(metaRes),
    ]);

    const durationMs = Math.round(performance.now() - started);
    const checkedAt = new Date().toISOString();

    if (!healthRes.ok || !readyRes.ok || !metaRes.ok) {
      return {
        state: "down",
        checkedAt,
        durationMs,
        message: "The API answered, but it is not ready.",
        healthStatus: healthRes.status,
        readyStatus: readyRes.status,
        metaStatus: metaRes.status,
        requestIds,
        details: { health, ready, meta },
      };
    }

    return {
      state: "up",
      checkedAt,
      durationMs,
      health: isRecord(health) ? health : { value: health },
      ready: isRecord(ready) ? ready : { value: ready },
      meta: isRecord(meta) ? meta : { value: meta },
      requestIds,
    };
  } catch (error) {
    const detail =
      error instanceof Error && error.message && error.message !== "fetch failed"
        ? ` ${error.message}`
        : " Nothing is listening at the API address, or the connection was refused.";
    return {
      state: "down",
      checkedAt: new Date().toISOString(),
      durationMs: Math.round(performance.now() - started),
      message: `The web server could not reach the API.${detail}`,
      healthStatus: null,
      readyStatus: null,
      metaStatus: null,
      requestIds,
      details: null,
    };
  }
}
