import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AudioLines, UsersRound } from "lucide-react";
import { useEditor, useWorkspace } from "../model/workspace";
import { findVoice, geminiVoice } from "../model/voices";
import { download, file, isSpeech, stage } from "../model/media";
import { studioKey } from "../model/api";
import { accountRequest, balanceKey, connectionKey } from "../video/api";
import { dollars } from "../video/useGeneration";
import { Button, Card, Select, TextArea, Input, DownloadLink } from "../ui";
import styles from "./composer.module.css";

const emotions = {
  natural: "Естественно",
  warm: "С теплотой",
  joy: "Радостно",
  fear: "Тревожно",
  anger: "С гневом",
  sad: "С грустью",
  whisper: "Шёпотом",
};

export function SpeechComposer() {
  const { characters, draft, updateDraft, setTab } = useEditor();
  const {
    navigation: { shot, open, pending },
    storageKey,
    session,
    videoConnection: { connection },
    unauthorized,
  } = useWorkspace();
  const cache = useQueryClient();
  const user = session.user!.id;
  const ready = !!(
    connection.data?.available &&
    connection.data.configured &&
    connection.data.key &&
    !connection.isError
  );
  const people = characters.items;
  const speaker =
    draft.speaker ??
    draft.characterIds?.find((id) =>
      people.some((item) => item.id === id && findVoice(item.voiceId)),
    ) ??
    people.find((item) => findVoice(item.voiceId))?.id;
  const actor = people.find((item) => item.id === speaker);
  const voice = findVoice(actor?.voiceId);
  const line = draft.line || "";
  const emotion = draft.emotion || "natural";
  const signature =
    ready && voice && line.trim()
      ? JSON.stringify({
          shot_id: shot.ID,
          voice: geminiVoice(voice.id),
          emotion,
          text: line.trim(),
          direction: (draft.direction || "").trim(),
        })
      : "";
  const [quote, setQuote] = useState<{ signature: string; price?: number }>();
  const [attempt, retry] = useState(0);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const lock = useRef(false);
  const previous = shot.Takes.findLast(
    (t) => isSpeech(t) && !t.Due && !t.Failed,
  );
  const current = shot.Takes.find((t) => isSpeech(t) && t.Due);
  const price = quote?.signature === signature ? quote.price : undefined;
  useEffect(() => {
    setMessage("");
    setQuote(undefined);
    if (!signature) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await accountRequest<{ estimated_micro_usd: number }>(
          "speech/quote",
          "POST",
          JSON.parse(signature),
          controller.signal,
        );
        if (!controller.signal.aborted)
          setQuote({ signature, price: result.estimated_micro_usd });
      } catch {
        if (!controller.signal.aborted) setQuote({ signature });
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [signature, attempt]);

  async function submit() {
    if (!price || !signature || pending || lock.current) return;
    lock.current = true;
    setSending(true);
    setMessage("");
    try {
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(signature + ":" + price),
      );
      const key =
        storageKey +
        ":speech:" +
        Array.from(new Uint8Array(digest), (n) =>
          n.toString(16).padStart(2, "0"),
        ).join("");
      const id = localStorage.getItem(key) || "tts-" + crypto.randomUUID();
      localStorage.setItem(key, id);
      const response = await fetch("/api/speech/jobs", {
        method: "POST",
        headers: {
          "X-Frameflow": "account",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...JSON.parse(signature),
          id,
          confirmed_micro_usd: price,
        }),
        signal: AbortSignal.timeout(125000),
      });
      if (response.status === 401) {
        unauthorized();
        return;
      }
      if (response.status >= 500) throw Error();
      const job = await response.json();
      if (!response.ok) {
        setMessage(job.error || "Не удалось отправить реплику.");
        setQuote({ signature });
      } else if (job.status === "succeeded" || job.status === "failed") {
        localStorage.removeItem(key);
        setMessage(
          job.status === "failed"
            ? "OpenRouter отклонил запрос. Проверьте ключ и баланс."
            : job.actual_cost_usd != null
              ? "Готово · " + dollars(job.actual_cost_usd)
              : "Готово. Уточняем стоимость.",
        );
      } else
        setMessage(
          "Результат уточняется. Не запускайте новую озвучку до сверки.",
        );
    } catch {
      setMessage(
        "Ответ не получен. Проверьте дубли. Повтор с тем же текстом и оценкой использует прежний запрос.",
      );
    } finally {
      await Promise.all(
        [studioKey, balanceKey(user), connectionKey(user)].map((queryKey) =>
          cache.invalidateQueries({ queryKey }),
        ),
      );
      lock.current = false;
      setSending(false);
    }
  }

  return (
    <Card
      role="region"
      aria-label="Озвучка реплики"
      className={styles.composer}
    >
      <div className={styles.speechOptions}>
        <Select
          aria-label="Персонаж для озвучки"
          value={actor?.id || ""}
          disabled={sending || !people.length}
          onChange={(event) => updateDraft({ speaker: event.target.value })}
        >
          {!actor && <option value="">Выберите персонажа</option>}
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name} · {findVoice(person.voiceId)?.name || "Без голоса"}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Эмоция"
          value={emotion}
          disabled={sending}
          onChange={(event) => updateDraft({ emotion: event.target.value })}
        >
          {Object.entries(emotions).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
        <Button
          title="Настроить голоса персонажей"
          aria-label="Настроить голоса персонажей"
          onClick={() => {
            setTab(1);
            open("library");
          }}
        >
          <UsersRound size={18} />
        </Button>
      </div>
      <div className={styles.prompt}>
        <TextArea
          rows={2}
          aria-label="Текст реплики"
          maxLength={1000}
          value={line}
          disabled={sending}
          placeholder="Что скажет персонаж?"
          onChange={(e) => updateDraft({ line: e.target.value })}
        />
      </div>
      <Input
        className={styles.direction}
        aria-label="Указания актёру"
        disabled={sending}
        maxLength={200}
        value={draft.direction || ""}
        placeholder="Подача, например «тихо, с паузой перед ответом»"
        onChange={(e) => updateDraft({ direction: e.target.value })}
      />
      {characters.status === "error" ? (
        <div className={styles.feedback}>
          Не удалось открыть персонажей.
          <Button onClick={characters.reload}>Повторить</Button>
        </div>
      ) : !ready || !voice ? (
        <div className={styles.feedback}>
          {connection.isFetching || characters.status === "loading"
            ? "Загружаем…"
            : !ready
              ? "Проверьте подключение OpenRouter в профиле."
              : actor?.voiceId
                ? "Выберите голос Gemini вместо WaveNet в карточке."
                : "Назначьте голос персонажу в материалах."}
        </div>
      ) : null}
      <div className={styles.feedback}>
        <span>
          Gemini 3.8 Flash TTS · OpenRouter
          <br />
          Цена зависит от длительности речи.
        </span>
        {signature && quote?.signature === signature && !price ? (
          <Button onClick={() => retry((n) => n + 1)}>
            Обновить стоимость
          </Button>
        ) : null}
        <Button
          variant="primary"
          className={styles.speak}
          disabled={!price || pending || sending}
          onClick={submit}
        >
          <AudioLines size={16} />
          {sending
            ? "Озвучиваем…"
            : current
              ? stage(current.VideoStatus)
              : price
                ? "Озвучить ≈ " + dollars(price / 1e6)
                : signature && !quote
                  ? "Считаем…"
                  : "Озвучить"}
        </Button>
      </div>
      {message && (
        <div role="status" className={styles.feedback}>
          {message}
        </div>
      )}
      {previous && (
        <div className={styles.speechResult}>
          <audio
            key={previous.ID}
            controls
            preload="metadata"
            aria-label="Последняя реплика"
            src={file(previous)}
          />
          <DownloadLink href={download(previous)}>Скачать WAV</DownloadLink>
        </div>
      )}
    </Card>
  );
}
