import { config } from "../config.js";

export interface ServiceResult<T> {
  data: T;
  source: "python-service" | "fallback";
  degraded?: boolean;
}

export async function callPlanningService<T>(
  path: string,
  payload: unknown,
  fallback: () => T
): Promise<ServiceResult<T>> {
  try {
    const url = new URL(path, config.planningServiceUrl);
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-internal-token": config.internalServiceToken
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3500)
    });
    if (!response.ok) throw new Error(`Planning service returned ${response.status}`);
    const data = (await response.json()) as T;
    return { data, source: "python-service" };
  } catch {
    return { data: fallback(), source: "fallback", degraded: true };
  }
}
