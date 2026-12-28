import { useQuery } from "@tanstack/react-query";
import { type ResponseData } from "./types";
import { APIError } from "../auth/api";

export async function api(
  url: "login" | "state" | "command",
  body?: object,
  key?: string,
  legacy = false,
): Promise<ResponseData> {
  const res = await fetch("/api/" + url, {
    cache: "no-store",
    credentials: "same-origin",
    signal: url === "state" ? AbortSignal.timeout(10000) : undefined,
    ...(body && {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Frameflow": legacy ? "demo" : "account",
        "Idempotency-Key": key || crypto.randomUUID(),
      },
      body: JSON.stringify(body),
    }),
  });
  if (!res.ok) {
    const raw = await res.text();
    let message = raw;
    try {
      message = JSON.parse(raw).error || raw;
    } catch {}
    throw new APIError(
      res.status,
      res.status < 500 ? message : "Сервер недоступен",
    );
  }
  return res.json();
}
export const studioKey = ["studio"] as const;
export function useStudioQuery(legacy: boolean) {
  return useQuery({
    queryKey: studioKey,
    queryFn: () => api("state", undefined, undefined, legacy),
    networkMode: "always",
    refetchInterval: ({ state }) => {
      if (
        !legacy &&
        state.data?.State.Projects.some((p) =>
          p.Episodes.some((e) =>
            e.Shots.some((s) => s.Takes.some((t) => t.VideoStatus && t.Due)),
          ),
        )
      )
        return state.status === "error" ? 8000 : 2500;
      if (!state.data?.State.Reserved) return false;
      return state.status === "error" ? 10000 : 800;
    },
    retry: (count, error) =>
      !(error instanceof APIError && error.status === 401) && count < 1,
  });
}
