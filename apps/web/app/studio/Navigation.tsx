import { ProjectSelect } from "../shared/ProjectSelect";
import styles from "./studio.module.css";
import { Button } from "../ui";
import {
  Plus,
  Pencil,
  Film,
  Mic,
  ChevronDown,
  Clapperboard,
  Folder,
} from "lucide-react";
import { modes } from "../model/catalog";
import { useWorkspace, useEditor } from "../model/workspace";

export function ModeSwitch() {
  const { kind: currentKind, selectMode } = useEditor();
  return (
    <div className={styles.modeSwitch} role="group" aria-label="Тип результата">
      {modes.map(({ label, kind }) => {
        const Icon = kind === "video" ? Film : Mic;
        return (
          <Button
            key={kind}
            aria-pressed={currentKind === kind}
            onClick={() => selectMode(kind)}
          >
            <Icon size={15} />
            {label}
          </Button>
        );
      })}
    </div>
  );
}

export function Navigation() {
  const {
    navigation: { project, episode, shot, open, navigate },
  } = useWorkspace();
  if (!project) return null;
  const choose = (id: string) => {
    const next = project.Episodes.find((x) => x.ID === id);
    if (next)
      navigate([project.ID, id, next === episode ? shot.ID : next.Shots[0].ID]);
  };
  return (
    <nav className={styles.navigation} aria-label="Проект">
      <div className={styles.project}>
        <span>Сериал</span>
        <div className={styles.picker}>
          <Folder size={17} />
          <ProjectSelect />
          <ChevronDown size={15} />
        </div>
        <Button
          aria-label="Изменить сериал"
          title="Переименовать или удалить сериал"
          onClick={() => open("editProject")}
        >
          <Pencil size={15} />
        </Button>
        <Button
          aria-label="Создать сериал"
          title="Создать сериал"
          onClick={() => open("project")}
        >
          <Plus size={16} />
        </Button>
      </div>
      <div className={styles.navHeading}>
        <span>Серии</span>
        <select
          aria-label="Серия"
          disabled={!episode}
          value={episode?.ID || ""}
          onChange={(event) => choose(event.target.value)}
        >
          {!episode && <option value="">Нет серий</option>}
          {project.Episodes.map((x) => (
            <option key={x.ID} value={x.ID}>
              {x.Name}
            </option>
          ))}
        </select>
        {episode && (
          <Button
            aria-label="Изменить серию"
            title="Переименовать или удалить выбранную серию"
            onClick={() => open("editEpisode")}
          >
            <Pencil size={15} />
          </Button>
        )}
        <Button
          aria-label="Новая серия"
          title="Новая серия"
          onClick={() => open("episode")}
        >
          <Plus size={16} />
        </Button>
      </div>
      <div className={styles.episodeList}>
        {project.Episodes.map((x) => (
          <Button
            key={x.ID}
            aria-current={episode === x ? "true" : undefined}
            onClick={() => choose(x.ID)}
          >
            <Clapperboard size={16} />
            <span title={x.Name}>{x.Name}</span>
            <small title="Количество кадров">{x.Shots.length}</small>
          </Button>
        ))}
      </div>
    </nav>
  );
}
