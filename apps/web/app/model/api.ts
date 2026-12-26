import { useQuery } from "@tanstack/react-query";
import { type ResponseData } from "./types";

export async function api(
  url: "login" | "state" | "command",
  body?: object,
  key?: string,
): Promise<ResponseData> {
  const res = await fetch("/api/" + url, {
    cache: "no-store",
    ...(body && {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Frameflow": "demo",
        "Idempotency-Key": key || crypto.randomUUID(),
      },
      body: JSON.stringify(body),
    }),
  });
  if (!res.ok)
    throw Error(res.status < 500 ? await res.text() : "Сервер недоступен");
  return res.json();
}
export const studioKey = ["studio"] as const;
export function useStudioQuery() {
  return useQuery({
    queryKey: studioKey,
    queryFn: () => api("state"),
    refetchInterval: (q) => (q.state.data?.State.Reserved ? 800 : false),
    retry: 1,
  });
}
