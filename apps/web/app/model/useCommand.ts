import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Command, ResponseData } from "./types";
import { api, studioKey } from "./api";
import { APIError } from "../auth/api";

export function useCommand(storageKey: string, onSuccess: () => void, legacy: boolean, unauthorized:()=>void) {
  const cache = useQueryClient();
  const [sending, setSending] = useState<Command | null>(null);
  const busy = sending !== null;
  const [error, setError] = useState("");
  async function send(
    command: Command,
    done?: (id: string, result: ResponseData) => void,
  ) {
    if (busy) return;
    setSending(command);
    setError("");
    const { Action } = command;
    const store =
        storageKey +
        ":pending:" +
        (Action === "login" ? "login" : JSON.stringify(command)),
      key = sessionStorage.getItem(store) || crypto.randomUUID();
    sessionStorage.setItem(store, key);
    try {
      const result = await api(
        Action === "login" ? "login" : "command",
        command,
        key,
        legacy,
      );
      sessionStorage.removeItem(store);
      await cache.cancelQueries({ queryKey: studioKey });
      cache.setQueryData(studioKey, result);
      onSuccess();
      done?.(result.ID, result);
    } catch (err) {
      if(!legacy&&err instanceof APIError&&err.status===401){unauthorized();return;}
      setError(
        err instanceof TypeError
          ? "Нет связи. Повторите попытку."
          : err instanceof Error
            ? err.message
            : "Ошибка связи",
      );
    } finally {
      setSending(null);
    }
  }
  return { busy, sending, error, send, clearError: () => setError("") };
}
