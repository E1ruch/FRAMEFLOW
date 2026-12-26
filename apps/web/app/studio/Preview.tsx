import { EmptyShot } from "./EmptyShot";
import layout from "../ui/layout.module.css";
import styles from "./player.module.css";
import { Button, cx } from "../ui";
import { useRef, useState } from "react";
import { Maximize, Play, Pause, AudioLines } from "lucide-react";
import { type Take } from "../model/types";
import { num, file, cover } from "../model/media";

export function Preview({ take }: { take?: Take }) {
  const v = useRef<HTMLVideoElement>(null);
  const [playing, set] = useState(false),
    [time, seek] = useState(0);
  if (!take) return <EmptyShot />;
  if (take.File.endsWith("jpg"))
    return (
      <img className={styles.media} src={file(take)} alt="Изображение кадра" />
    );
  if (take.File.endsWith("mp3"))
    return (
      <div className={styles.placeholder}>
        <AudioLines size={42} />
        Тестовая реплика · Милена
        <audio controls src={file(take)} />
      </div>
    );
  const toggle = () => (playing ? v.current?.pause() : v.current?.play());
  return (
    <>
      <video
        className={cx(
          styles.media,
          take.Input.Format === "tall" && styles.tall,
        )}
        poster={take.Input.Format === "wide" ? cover(take) : undefined}
        playsInline
        ref={v}
        src={file(take)}
        onClick={() => {
          if (!v.current?.controls) toggle();
        }}
        onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
        onPlay={() => set(true)}
        onPause={() => set(false)}
      />
      {!playing && (
        <Button
          className={styles.play}
          aria-label="Воспроизвести"
          onClick={toggle}
        >
          <Play fill="white" size={23} />
        </Button>
      )}
      <div className={cx(styles.controls, layout.row)}>
        <Button onClick={toggle} aria-label={playing ? "Пауза" : "Смотреть"}>
          {playing ? <Pause fill="white" /> : <Play fill="white" />}
        </Button>
        <span>
          0:{num(Math.floor(time))} <small>/ 0:05</small>
        </span>
        <input
          aria-label="Позиция видео"
          type="range"
          min={0}
          max={5}
          step={0.01}
          value={time}
          onChange={(e) => {
            if (v.current) v.current.currentTime = +e.target.value;
          }}
        />
        <Button
          aria-label="На весь экран"
          onClick={() => {
            const video = v.current as
              | (HTMLVideoElement & {
                  webkitEnterFullscreen?: () => void;
                })
              | null;
            if (!video) return;
            if (!video.requestFullscreen) {
              video.webkitEnterFullscreen?.();
              return;
            }
            video.onfullscreenchange = () => {
              video.controls = document.fullscreenElement === video;
            };
            video
              .requestFullscreen()
              .catch(() => video.webkitEnterFullscreen?.());
          }}
        >
          <Maximize />
        </Button>
      </div>
    </>
  );
}
