import { studioKey } from "../model/api";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { preparePhotos, type Scene } from "../happywan/scene";
import { accountRequest, balanceKey, connectionKey, pendingKey } from "./api";
import { ApiError, videoRequest, type Job } from "./request";

type Settings = {
  model: string;
  ratio: string;
  duration: number;
  resolution: string;
  audio: boolean;
  reference_count: number;
};
type Estimate = { model?: string; estimated_micro_usd: number };

export function dollars(value: number) {
  return (
    "$" +
    value.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    })
  );
}

export function useGeneration(user: string, settings?: Settings) {
  const cache = useQueryClient();
  const key = pendingKey(user);
  const signature =
    settings && JSON.stringify({ provider: "openrouter", ...settings });
  const [estimate, setEstimate] = useState<{
    signature: string;
    price?: number;
  }>();
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(false);
  const lock = useRef(false);
  const [job, setJob] = useState<Job>();
  const active =
    job && !["failed", "succeeded", "canceled"].includes(job.status);
  const retry = () => {
    setEstimate(undefined);
    setAttempt((n) => n + 1);
  };
  useEffect(() => {
    if (!user) return;
    const sync = () => setWaiting(!!localStorage.getItem(key));
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [user, key]);
  useEffect(() => {
    setEstimate(undefined);
    if (!signature) return;
    const control = new AbortController();
    const timer = setTimeout(async () => {
      const params = JSON.parse(signature);
      try {
        const data = await accountRequest<Estimate>(
          "video/quote",
          "POST",
          params,
          control.signal,
        );
        const price = data.estimated_micro_usd;
        if (
          !Number.isSafeInteger(price) ||
          price <= 0 ||
          (data.model && data.model !== params.model)
        )
          throw Error();
        if (!control.signal.aborted) setEstimate({ signature, price });
      } catch {
        if (!control.signal.aborted) setEstimate({ signature });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [signature, attempt]);
  useEffect(() => {
    if (!job) return;
    if (!active) {
      void cache.invalidateQueries({ queryKey: studioKey });
      void cache.invalidateQueries({ queryKey: balanceKey(user) });
      void cache.invalidateQueries({ queryKey: connectionKey(user) });
      return;
    }
    const timer = setInterval(() => {
      void videoRequest<Job>(true, "jobs/" + encodeURIComponent(job.id))
        .then((next) => {
          if (next.id === job.id) setJob(next);
        })
        .catch(() => setMessage("Проверьте статус в истории видео."));
    }, 10000);
    return () => clearInterval(timer);
  }, [active, job, user, cache]);

  const current =
    signature && estimate?.signature === signature ? estimate : undefined;
  const price = current?.price;
  const blocked = !!active || waiting || sending || !price;
  async function submit(shotID: string, prompt: string, scene?: Scene) {
    if (!user || blocked || lock.current || !settings || !price) return;
    lock.current = true;
    setSending(true);
    setMessage("");
    setJob(undefined);
    let id = "";
    try {
      const { reference_count, ...params } = settings;
      const media = scene ? await preparePhotos(scene.photos) : undefined;
      if ((media?.length || 0) !== reference_count)
        throw Error("Проверьте выбранные фото.");
      if (localStorage.getItem(key)) {
        setWaiting(true);
        return;
      }
      const uuid = crypto.randomUUID();
      localStorage.setItem(key, uuid);
      id = uuid;
      const result = await videoRequest<Job>(true, "jobs", {
        ...params,
        provider: "openrouter",
        prompt,
        media,
        id,
        shot_id: shotID,
        confirmed_micro_usd: price,
      });
      if (result.id !== id) throw Error();
      setJob(result);
      if (localStorage.getItem(key) === id) localStorage.removeItem(key);
    } catch (err) {
      if (!id) {
        setMessage(
          err instanceof Error && err.constructor === Error
            ? err.message
            : "Не удалось подготовить запрос. Проверьте фото и доступ к хранилищу.",
        );
      } else if (
        err instanceof ApiError &&
        (err.job?.id === id ||
          (err.serverRejected &&
            [400, 401, 403, 409, 503].includes(err.status)))
      ) {
        if (localStorage.getItem(key) === id) localStorage.removeItem(key);
        if (err.job) setJob(err.job);
        setMessage(err.message);
        retry();
      } else setWaiting(true);
    } finally {
      if (id) await cache.invalidateQueries({ queryKey: studioKey });
      setSending(false);
      lock.current = false;
    }
  }
  return {
    price,
    blocked,
    submit,
    sending,
    quoteFailed: !!current && !price,
    retry,
    notice: waiting
      ? "Сверьте предыдущий запрос в истории видео."
      : message ||
        (job
          ? job.status === "succeeded"
            ? "Видео готово"
            : active
              ? "Видео в обработке"
              : "Генерация остановлена"
          : ""),
  };
}
