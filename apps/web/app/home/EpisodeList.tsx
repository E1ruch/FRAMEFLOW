import layout from "../ui/layout.module.css";
import styles from "./home.module.css";
import { Button, CardButton, cx } from "../ui";
import { Plus, Layers, ArrowUpRight, Film } from "lucide-react";
import { selectedTake, cover } from "../model/media";
import { useWorkspace } from "../model/workspace";

export function EpisodeList() {
  const {
    navigation: { project, episode, shot, navigate, open },
  } = useWorkspace();
  return (
    <>
      <div className={cx(layout.row, layout.spread, styles.episodeHeading)}>
        <h2>
          Серии <small>{project.Episodes.length}</small>
        </h2>
        <Button onClick={() => open("episode")}>
          <Plus />
          Новая серия
        </Button>
      </div>
      <section className={styles.episodeCards} aria-label="Серии">
        {project.Episodes.map((ep) => {
          const src = cover(selectedTake(ep.Shots[0]));
          return (
            <CardButton
              key={ep.ID}
              onClick={() =>
                navigate([
                  project.ID,
                  ep.ID,
                  ep === episode ? shot.ID : ep.Shots[0].ID,
                ])
              }
            >
              <span className={styles.still}>
                {src ? <img src={src} alt="" /> : <Film size={36} />}
                <small>
                  <Layers />
                  {ep.Shots.length}
                </small>
              </span>
              <span className={cx(layout.row, layout.spread, styles.caption)}>
                {ep.Name}
                <ArrowUpRight />
              </span>
            </CardButton>
          );
        })}
      </section>
    </>
  );
}
