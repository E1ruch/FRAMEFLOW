import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Command, ResponseData } from "./types";
import { api, studioKey } from "./api";

export function useCommand(storageKey: string, onSuccess: () => void) {
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(
    command: Command,
    done?: (id: string, result: ResponseData) => void,
  ) {
    if (busy) return;
    setBusy(true);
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
      );
      sessionStorage.removeItem(store);
      await cache.cancelQueries({ queryKey: studioKey });
      cache.setQueryData(studioKey, result);
      onSuccess();
      done?.(result.ID, result);
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Нет связи. Повторите попытку."
          : err instanceof Error
            ? err.message
            : "Ошибка связи",
      );
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, send, clearError: () => setError("") };
}
