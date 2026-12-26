import { Plus, Layers, ArrowUpRight, Film } from "lucide-react";
import { selectedTake, cover } from "../model/media";
import { useWorkspace } from "../model/workspace";

export function EpisodeList() {
  const {
    navigation: { project, episode, shot, navigate, open },
  } = useWorkspace();
  return (
    <>
      <div className="row spread episodeHeading">
        <h2>
          Серии <small>{project.Episodes.length}</small>
        </h2>
        <button onClick={() => open("episode")}>
          <Plus />
          Новая серия
        </button>
      </div>
      <section className="episodeCards" aria-label="Серии">
        {project.Episodes.map((ep) => {
          const src = cover(selectedTake(ep.Shots[0]));
          return (
            <button
              key={ep.ID}
              onClick={() =>
                navigate([
                  project.ID,
                  ep.ID,
                  ep === episode ? shot.ID : ep.Shots[0].ID,
                ])
              }
            >
              <span className="still">
                {src ? <img src={src} alt="" /> : <Film size={36} />}
                <small>
                  <Layers />
                  {ep.Shots.length}
                </small>
              </span>
              <span className="row spread">
                {ep.Name}
                <ArrowUpRight />
              </span>
            </button>
          );
        })}
      </section>
    </>
  );
}
