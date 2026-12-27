import styles from "./studio.module.css";
import { Button, Spinner, cx } from "../ui";
import { useRef, useEffect } from "react";
import { Clapperboard, Plus, Play, Image as ImageIcon, AudioLines, AlertCircle } from "lucide-react";
import { num, selectedTake, cover } from "../model/media";
import { useWorkspace } from "../model/workspace";

export function ShotStrip() {
  const {
    navigation: { episode, shot, project, navigate, open },
    commands: { send, busy },
  } = useWorkspace();
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [shot.ID]);
  const choose = (id: string, preview = false) => {
    navigate([project.ID, episode.ID, id]);
    if (preview) open("preview");
  };
  return (
    <div role="group" aria-label="Кадры серии" className={styles.shots}>
      {episode.Shots.map((x, i) => {
        const take = selectedTake(x);
        const src = cover(take);
        const audio = take?.File.endsWith("mp3");
        const image = take?.File.endsWith("jpg");
        const waiting = x.Takes.some(t => !!t.Due);
        const failed = x.Takes.at(-1)?.Failed;
        return (
          <div className={styles.shotCell} key={x.ID}>
            <Button
              className={cx(styles.shotCard, x === shot && styles.activeCard)}
              ref={x === shot ? active : null}
              onClick={() => choose(x.ID)}
              onDoubleClick={() => choose(x.ID, true)}
              aria-pressed={x === shot}
              aria-label={"Кадр " + (i + 1)}
              onKeyDown={event => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {event.preventDefault();choose(x.ID,true);}
              }}
            >
              {src ? <img src={src} alt="" /> : <div className={styles.emptyCard}>{audio ? <AudioLines size={25}/> : <Clapperboard size={25}/>}</div>}
              <span className={styles.frameNumber}>{num(i+1)}</span>
              {waiting && <span role="status" className={styles.cardStatus}><Spinner label={null}/> Создаём…</span>}
              {!waiting && failed && <span role="status" className={styles.cardStatus}><AlertCircle size={14}/> Ошибка</span>}
            </Button>
            {take && !take.Failed && !take.Due && (
              <Button className={styles.playBadge} onClick={() => choose(x.ID,true)} aria-label={"Смотреть кадр " + (i+1)} title="Просмотреть дубль">
                {audio ? <AudioLines size={13}/> : image ? <ImageIcon size={13}/> : <><Play fill="currentColor" size={11}/>5 с</>}
              </Button>
            )}
          </div>
        );
      })}
      <Button
        className={styles.addCard}
        disabled={busy}
        aria-label="Добавить кадр"
        onClick={() => send({ Action:"shot",Parent:episode.ID }, id => navigate([project.ID,episode.ID,id]))}
      ><Plus size={24}/><span>Добавить кадр</span></Button>
    </div>
  );
}
