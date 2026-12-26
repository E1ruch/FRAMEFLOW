import { useRef, useState } from "react";
import { Clapperboard, Maximize, Play, Pause, AudioLines } from "lucide-react";
import { type Take } from "../model/types";
import { num, file, cover } from "../model/media";

export function Preview({ take }: { take?: Take }) {
  const v = useRef<HTMLVideoElement>(null);
  const [playing, set] = useState(false),
    [time, seek] = useState(0);
  if (!take)
    return (
      <div className="placeholder">
        <Clapperboard size={42} />
        Опишите первый кадр ниже
      </div>
    );
  if (take.File.endsWith("jpg"))
    return <img className="media" src={file(take)} alt="Изображение кадра" />;
  if (take.File.endsWith("mp3"))
    return (
      <div className="placeholder">
        <AudioLines size={42} />
        Тестовая реплика · Милена
        <audio controls src={file(take)} />
      </div>
    );
  const toggle = () => (playing ? v.current?.pause() : v.current?.play());
  return (
    <>
      <video
        className={"media " + take.Input.Format}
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
        <button className="play" aria-label="Воспроизвести" onClick={toggle}>
          <Play fill="white" size={23} />
        </button>
      )}
      <div className="controls row">
        <button onClick={toggle} aria-label={playing ? "Пауза" : "Смотреть"}>
          {playing ? <Pause fill="white" /> : <Play fill="white" />}
        </button>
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
        <button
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
        </button>
      </div>
    </>
  );
}
