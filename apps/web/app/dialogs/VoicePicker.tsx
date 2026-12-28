import { useEffect, useRef, useState } from "react";
import { AudioLines, Check, Play, Square } from "lucide-react";
import { SpeechSample } from "./SpeechSample";
import { useWorkspace } from "../model/workspace";
import {
  geminiVoice,
  findVoice,
  samplePath,
  voices,
  type VoiceId,
} from "../model/voices";
import { Button, Select } from "../ui";
import styles from "./materials.module.css";

export function VoicePicker({
  value,
  onChange,
  disabled,
}: {
  value?: VoiceId;
  onChange: (id?: VoiceId) => void;
  disabled: boolean;
}) {
  const { legacy, videoConnection } = useWorkspace();
  const selected = findVoice(value);
  const [gender, setGender] = useState<string>(selected?.gender ?? "Женский");
  const [age, setAge] = useState<string>(selected?.age ?? "Взрослый");
  const sample = useRef<HTMLAudioElement>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<VoiceId>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    () => () => {
      player.current?.pause();
      player.current = null;
    },
    [],
  );

  function stop() {
    player.current?.pause();
    player.current = null;
    setPlaying(undefined);
    setLoading(false);
    setError("");
  }

  async function listen(id: VoiceId) {
    stop();
    if (playing === id) return;
    sample.current?.pause();
    const audio = new Audio(samplePath(id));
    player.current = audio;
    setPlaying(id);
    setLoading(true);
    function failed() {
      if (player.current !== audio) return;
      stop();
      setError("Не удалось воспроизвести пример. Нажмите «Послушать» ещё раз.");
    }
    audio.onerror = failed;
    audio.onended = () => {
      if (player.current === audio) stop();
    };
    try {
      await audio.play();
      if (player.current === audio) setLoading(false);
    } catch {
      failed();
    }
  }

  return (
    <fieldset className={styles.voices} disabled={disabled}>
      <legend>Голос персонажа · Gemini TTS</legend>
      <div className={styles.top}>
        <span aria-live="polite">
          {selected ? "Выбран голос · " + selected.name : "Голос не выбран"}
        </span>
        {selected && (
          <Button
            onClick={() => {
              stop();
              onChange();
            }}
          >
            Снять выбор
          </Button>
        )}
      </div>
      {value && !selected && (
        <p role="status">
          Для прежнего голоса WaveNet нет точного соответствия. Выберите голос
          Gemini.
        </p>
      )}
      <div className={styles.filters}>
        <label>
          Пол
          <Select
            aria-label="Пол голоса"
            value={gender}
            onChange={(event) => {
              stop();
              setGender(event.target.value);
            }}
          >
            <option>Женский</option>
            <option>Мужской</option>
          </Select>
        </label>
        <label>
          Возраст
          <Select
            aria-label="Возраст голоса"
            value={age}
            onChange={(event) => {
              stop();
              setAge(event.target.value);
            }}
          >
            <option>Молодой</option>
            <option>Взрослый</option>
            <option>Пожилой</option>
          </Select>
        </label>
      </div>
      <div className={styles.voiceList}>
        {voices
          .filter((v) => v.gender === gender && v.age === age)
          .map((v) => {
            const active = playing === v.id;
            const action = active
              ? loading
                ? "Загрузка…"
                : "Остановить"
              : "Послушать";
            return (
              <div className={styles.voice} key={v.id}>
                <Button
                  className={styles.pick}
                  aria-label={"Выбрать голос " + v.name}
                  aria-pressed={value === v.id}
                  onClick={() => {
                    if (!active) stop();
                    onChange(v.id);
                  }}
                >
                  {value === v.id ? (
                    <Check size={17} />
                  ) : (
                    <AudioLines size={17} />
                  )}
                  <span className={styles.info}>
                    <strong>{v.name}</strong>
                    <small>{v.tone}</small>
                  </span>
                </Button>
                <Button
                  className={styles.listen}
                  aria-label={action + " · " + v.name}
                  onClick={() => void listen(v.id)}
                >
                  {active ? <Square size={13} /> : <Play size={13} />}
                  {action}
                </Button>
              </div>
            );
          })}
      </div>
      {selected &&
        selected.gender === gender &&
        selected.age === age &&
        !legacy &&
        videoConnection.connection.data?.configured && (
          <SpeechSample
            player={sample}
            key={selected.id}
            voice={geminiVoice(selected.id)}
            name={selected.name}
            stop={stop}
          />
        )}
      {error && <p role="alert">{error}</p>}
      <small>
        Нажмите на имя для выбора. Возраст условный. Бесплатные примеры Google
        на русском и английском показывают тембр. Реальная подача Gemini зависит
        от реплики и эмоции.
      </small>
    </fieldset>
  );
}
