import { ProjectSelect } from "../shared/ProjectSelect";
import {
  House,
  Image,
  Video,
  Sparkles,
  Plus,
  Clapperboard,
} from "lucide-react";
import { Button, cx } from "../ui";
import { useWorkspace, useEditor } from "../model/workspace";
import styles from "./rail.module.css";

export function ProjectRail() {
  const {
    navigation: {
      inImages,
      openHappyWan,
      projects,
      goHome,
      openImages,
      open,
      project,
      episode,
      shot,
      navigate,
      selectProject,
    },
  } = useWorkspace();
  const { selectMode } = useEditor();
  function createVideo() {
    if (!project) return open("project");
    selectMode("video");
    navigate([project.ID, episode.ID, shot.ID]);
  }
  return (
    <nav
      className={cx(styles.rail, !inImages && styles.home)}
      aria-label="Разделы"
    >
      <div className={styles.links}>
        <Button onClick={goHome} aria-current={!inImages ? "page" : undefined}>
          <House />
          Главная
        </Button>
        <Button
          onClick={openImages}
          aria-current={inImages ? "page" : undefined}
        >
          <Image />
          Картинка
        </Button>
        <Button onClick={createVideo}>
          <Video />
          Видео
        </Button>
        <Button onClick={openHappyWan}>
          <Sparkles />
          HappyWan
        </Button>
      </div>
      {projects.length > 0 && (
        <div className={styles.projects}>
          <span>Мои сериалы</span>
          <ProjectSelect />
          {projects.map((p) => (
            <Button
              key={p.ID}
              onClick={() => selectProject(p)}
              title={p.Name}
              aria-current={p === project ? "true" : undefined}
            >
              <Clapperboard />
              <span>{p.Name}</span>
            </Button>
          ))}
          <Button
            aria-label="Создать сериал"
            title="Создать сериал"
            onClick={() => open("project")}
          >
            <Plus />
            <span>Создать сериал</span>
          </Button>
        </div>
      )}
    </nav>
  );
}
