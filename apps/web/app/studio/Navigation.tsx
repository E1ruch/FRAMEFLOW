import { ProjectSelect } from "../shared/ProjectSelect";
import shell from "../shared/shell.module.css";
import styles from "./studio.module.css";
import { Button, cx } from "../ui";
import { Plus, ChevronLeft, Film, Image, Mic, Sparkles } from "lucide-react";
import { modes } from "../model/catalog";
import { useWorkspace, useEditor } from "../model/workspace";

export function ModeSwitch() {
  const { model, selectMode } = useEditor();
  return (
    <div className={styles.modeSwitch} role="group" aria-label="Тип результата">
      {modes.map(({ label, kind }) => {
        const Icon = { video: Film, image: Image, voice: Mic }[kind];
        return (
          <Button
            key={kind}
            aria-pressed={model.Kind === kind}
            onClick={() => selectMode(kind)}
          >
            <Icon size={15} />
            <span>{label}</span>
          </Button>
        );
      })}
    </div>
  );
}
export function Navigation() {
  const {
    navigation: {
      project,
      episode,
      goHome,
      open,
      navigate,
      openHappyWan,
      openImages,
    },
  } = useWorkspace();
  return (
    <nav className={styles.navigation} aria-label="Проект">
      <Button className={cx(shell.side, shell.mobile)} onClick={goHome}>
        <ChevronLeft /> На главную
      </Button>
      <div className={styles.project}>
        <ProjectSelect />
        <Button
          aria-label="Создать сериал"
          title="Создать сериал"
          onClick={() => open("project")}
        >
          <Plus size={16} />
        </Button>
      </div>
      <ModeSwitch />
      {project && (
        <>
          <div className={styles.navHeading}>
            Серии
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
                onClick={() => navigate([project.ID, x.ID, x.Shots[0].ID])}
              >
                <span>{x.Name}</span>
                <small>{x.Shots.length}</small>
              </Button>
            ))}
          </div>
        </>
      )}
      <div className={styles.navBottom}>
        <Button onClick={openImages}>
          <Image size={16} />
          Картинки
        </Button>
        <Button onClick={openHappyWan}>
          <Sparkles size={16} />
          HappyWan <small>API</small>
        </Button>
      </div>
    </nav>
  );
}
