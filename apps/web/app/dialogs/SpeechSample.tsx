import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { accountRequest, balanceKey, connectionKey } from "../video/api";
import { dollars } from "../video/useGeneration";
import { useWorkspace } from "../model/workspace";
import { Button } from "../ui";
import styles from "./materials.module.css";

type Result = { id?: string; status?: string; estimated_micro_usd?: number };

export function SpeechSample({
  player,
  voice,
  name,
  stop,
}: {
  player: React.RefObject<HTMLAudioElement | null>;
  voice: string;
  name: string;
  stop: () => void;
}) {
  const { storageKey, session } = useWorkspace();
  const cache = useQueryClient();
  const [sample, setSample] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const price = sample?.estimated_micro_usd;

  async function run() {
    if (lock.current) return;
    stop();
    lock.current = true;
    setBusy(true);
    setError("");
    const key = storageKey + ":speech-preview:" + voice;
    try {
      const body = { preview: true, voice };
      if (!price) {
        const quote = await accountRequest<Result>(
          "speech/quote",
          "POST",
          body,
        );
        setSample(quote);
        return;
      }
      const id = localStorage.getItem(key) || "tts-" + crypto.randomUUID();
      localStorage.setItem(key, id);
      const result = await accountRequest<Result>("speech/jobs", "POST", {
        ...body,
        id,
        confirmed_micro_usd: price,
      });
      if (result.status === "succeeded" || result.status === "failed")
        localStorage.removeItem(key);
      if (result.status === "succeeded") setSample(result);
      else if (result.status === "failed") {
        setError("Проба отклонена. Проверьте ключ и баланс.");
        setSample(undefined);
      } else {
        setError(
          "Проба требует сверки. Дождитесь проверки перед новым запуском.",
        );
        setSample(undefined);
      }
    } catch {
      setError(
        price
          ? "Проверьте готовность пробы и лимит аккаунта."
          : "Не удалось получить стоимость. Проверьте OpenRouter.",
      );
      setSample(undefined);
    } finally {
      if (price)
        for (const queryKey of [
          balanceKey(session.user!.id),
          connectionKey(session.user!.id),
        ])
          void cache.invalidateQueries({ queryKey });
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <div className={styles.sample}>
      <strong>Русская проба Gemini · {name}</strong>
      {sample?.id ? (
        <audio
          ref={player}
          controls
          preload="metadata"
          onPlay={stop}
          aria-label="Проба Gemini"
          src={"/api/speech/files/" + encodeURIComponent(sample.id)}
        />
      ) : (
        <>
          <small>«Подожди… Слышишь? Это море. Мы и правда добрались!»</small>
          {price && (
            <small>
              Платно через OpenRouter. Цена зависит от длительности. Готовая
              проба сохраняется в аккаунте.
            </small>
          )}
          <Button variant="secondary" disabled={busy} onClick={run}>
            {busy
              ? price
                ? "Озвучиваем…"
                : "Проверяем…"
              : price
                ? "Создать пробу ≈ " + dollars(price / 1e6)
                : "Проверить пробу и цену"}
          </Button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
