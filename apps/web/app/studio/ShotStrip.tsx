import styles from "./player.module.css";
import { Button, Spinner, cx } from "../ui";
import { useRef, useEffect } from "react";
import {
  Clapperboard,
  Plus,
  Play,
  Image as ImageIcon,
  AudioLines,
} from "lucide-react";
import { num, selectedTake, cover } from "../model/media";
import { useWorkspace } from "../model/workspace";

export function ShotStrip({
  grid,
  onSelect,
}: {
  grid: boolean;
  onSelect: () => void;
}) {
  const {
    navigation: { episode, shot, project, navigate },
    commands: { send, busy },
  } = useWorkspace();
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [shot.ID, grid]);
  return (
    <div
      role="group"
      aria-label="Кадры серии"
      className={cx(styles.strip, grid && styles.gallery)}
    >
      {episode.Shots.map((x, i) => {
        const take = selectedTake(x);
        const src = cover(take);
        const audio = take?.File.endsWith("mp3");
        return (
          <Button
            key={x.ID}
            ref={x === shot ? active : null}
            onClick={() => {
              navigate([project.ID, episode.ID, x.ID]);
              onSelect();
            }}
            aria-pressed={x === shot}
            aria-label={"Кадр " + (i + 1)}
          >
            {src ? (
              <img src={src} alt="" />
            ) : audio ? (
              <AudioLines />
            ) : (
              <Clapperboard />
            )}
            <span>{num(i + 1)}</span>
            {grid && take && (
              <small>
                {audio ? (
                  <AudioLines />
                ) : take.File.endsWith("jpg") ? (
                  <ImageIcon />
                ) : (
                  <>
                    <Play fill="currentColor" />5 с
                  </>
                )}
              </small>
            )}
            {!!x.Takes.at(-1)?.Due && <Spinner className={styles.spin} />}
          </Button>
        );
      })}
      <Button
        className={styles.add}
        disabled={busy}
        aria-label="Добавить кадр"
        onClick={() =>
          send({ Action: "shot", Parent: episode.ID }, (id) => {
            navigate([project.ID, episode.ID, id]);
            onSelect();
          })
        }
      >
        <Plus size={24} />
      </Button>
    </div>
  );
}
