import { useRef, useEffect } from "react";
import { Clapperboard, Plus, LoaderCircle } from "lucide-react";
import { num, selectedTake, cover } from "../model/media";
import { useWorkspace } from "../model/workspace";

export function ShotStrip() {
  const {
    navigation: { episode, shot, project, navigate },
    commands: { send, busy },
  } = useWorkspace();
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [shot.ID]);
  return (
    <div className="strip">
      {episode.Shots.map((x, i) => (
        <button
          key={x.ID}
          ref={x === shot ? active : null}
          className={x === shot ? "active" : ""}
          onClick={() => navigate([project.ID, episode.ID, x.ID])}
          aria-pressed={x === shot}
          aria-label={"Кадр " + (i + 1)}
        >
          {cover(selectedTake(x)) ? (
            <img src={cover(selectedTake(x))} alt="" />
          ) : (
            <Clapperboard />
          )}
          <span>{num(i + 1)}</span>
          {!!x.Takes.at(-1)?.Due && (
            <LoaderCircle aria-label="Загрузка" className="spin" />
          )}
        </button>
      ))}
      <button
        className="add"
        disabled={busy}
        aria-label="Добавить кадр"
        onClick={() =>
          send({ Action: "shot", Parent: episode.ID }, (id) =>
            navigate([project.ID, episode.ID, id]),
          )
        }
      >
        <Plus size={24} />
      </button>
    </div>
  );
}
