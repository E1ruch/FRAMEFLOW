import { Clapperboard, Plus, Layers, Check, History, Film } from "lucide-react";
import { selectedTake, cover } from "../model/media";

import { useWorkspace } from "../model/workspace";

export function ProjectRail() {
  const {
    navigation: { open, projects, project, goHome, selectProject, openStudio },
  } = useWorkspace();
  return (
    <aside className="rail">
      <nav aria-label="Разделы">
        <button aria-current="page" onClick={goHome}>
          <Clapperboard />
          Главная
        </button>
        {project && (
          <button onClick={() => openStudio()}>
            <Film />
            Студия
          </button>
        )}
        {project && (
          <button onClick={() => openStudio("library")}>
            <Layers />
            Материалы
          </button>
        )}
        {project && (
          <button onClick={() => openStudio("takes")}>
            <History />
            Дубли
          </button>
        )}
      </nav>
      <div className="heading">
        Мои сериалы
        <button aria-label="Новый сериал" onClick={() => open("project")}>
          <Plus />
        </button>
      </div>
      {projects.map((x) => {
        const src = cover(selectedTake(x.Episodes[0].Shots[0]));
        return (
          <button
            key={x.ID}
            className="episode"
            aria-pressed={x === project}
            onClick={() => selectProject(x)}
          >
            {src ? <img src={src} alt="" /> : <Film />}
            <span>{x.Name}</span>
            {x === project && <Check />}
          </button>
        );
      })}
      {!project && <p>Здесь появятся ваши сериалы</p>}
    </aside>
  );
}
