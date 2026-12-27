type JobStatus =
  | "sending"
  | "pending"
  | "running"
  | "unknown"
  | "download_pending"
  | "succeeded"
  | "failed"
  | "canceled";
export type Job = {
  id: string;
  provider?: "openrouter" | "happywan";
  model?: string;
  status: JobStatus;
  task_id?: string;
  estimated_micro_usd: number;
  actual_cost_usd?: number | string;
  generation_id?: string;
  created: string;
  last_poll?: string;
  output?: unknown;
  usage_duration?: number;
  last_error?: string;
};
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public job?: Job,
    public serverRejected = false,
  ) {
    super(message);
  }
}
export async function videoRequest<T>(
  account: boolean,
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(
    (account ? "/api/video/" : "/api/happywan/") + path,
    {
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(35000),
      ...(body !== undefined
        ? {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(account
                ? { "X-Frameflow": "account" }
                : { "X-Frameflow-HappyWan": "1" }),
            },
            body: JSON.stringify(body),
          }
        : {}),
    },
  );
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw new ApiError(
      response.status,
      result?.error || "Не удалось связаться с локальным API генерации.",
      result?.job,
      typeof result?.error === "string",
    );
  return result as T;
}
