import shell from "../shared/shell.module.css";
import styles from "./home.module.css";
import { Button, cx } from "../ui";
import { Clapperboard, Plus, Layers, Check, History, Film } from "lucide-react";
import { selectedTake, cover } from "../model/media";

import { useWorkspace } from "../model/workspace";

export function ProjectRail() {
  const {
    navigation: { open, projects, project, goHome, selectProject, openStudio },
  } = useWorkspace();
  return (
    <aside className={cx(shell.aside, shell.rail, styles.rail)}>
      <nav aria-label="Разделы">
        <Button aria-current="page" onClick={goHome}>
          <Clapperboard />
          Главная
        </Button>
        {project && (
          <Button onClick={() => openStudio()}>
            <Film />
            Студия
          </Button>
        )}
        {project && (
          <Button onClick={() => openStudio("library")}>
            <Layers />
            Материалы
          </Button>
        )}
        {project && (
          <Button onClick={() => openStudio("takes")}>
            <History />
            Дубли
          </Button>
        )}
      </nav>
      <div className={shell.heading}>
        Мои сериалы
        <Button aria-label="Новый сериал" onClick={() => open("project")}>
          <Plus />
        </Button>
      </div>
      {projects.map((x) => {
        const src = cover(selectedTake(x.Episodes[0].Shots[0]));
        return (
          <Button
            key={x.ID}
            className={shell.episode}
            aria-pressed={x === project}
            onClick={() => selectProject(x)}
          >
            {src ? <img src={src} alt="" /> : <Film />}
            <span>{x.Name}</span>
            {x === project && <Check />}
          </Button>
        );
      })}
      {!project && <p>Здесь появятся ваши сериалы</p>}
    </aside>
  );
}
