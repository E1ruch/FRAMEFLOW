import layout from "../ui/layout.module.css";
import styles from "./home.module.css";
import { Button, cx } from "../ui";
import {
  Clapperboard,
  ChevronRight,
  Plus,
  ArrowRight,
  ChevronLeft,
  Sparkles,
} from "lucide-react";
import { num, selectedTake, cover } from "../model/media";
import { useWorkspace } from "../model/workspace";

export function Banners() {
  const {
    navigation: {
      project,
      episode,
      featuredIndex,
      featured,
      slide,
      setSlide,
      openStudio,
      open,
    },
  } = useWorkspace();
  const poster = featured && cover(selectedTake(featured));
  return (
    <div className={styles.banners}>
      {project && (
        <section className={styles.spotlight} aria-label="Просмотр кадров">
          {poster && (
            <img
              className={styles.poster}
              key={featured.ID}
              src={poster}
              alt=""
            />
          )}
          <div className={styles.featureCopy}>
            <div className={cx(layout.row, styles.eyebrow)}>
              <Clapperboard />В работе
            </div>
            <h1 title={project.Name}>{project.Name}</h1>
            <div className={cx(layout.row, styles.metadata)} aria-live="polite">
              <span>{episode.Name}</span> <i /> Кадр {num(featuredIndex + 1)}
            </div>
            <Button
              variant="primary"
              className={styles.cta}
              onClick={() => openStudio()}
            >
              {slide ? "Открыть кадр" : "Продолжить"} <ArrowRight />
            </Button>
          </div>
          {episode.Shots.length > 1 && (
            <div className={cx(layout.row, styles.paging)}>
              <Button
                aria-label="Предыдущий кадр"
                onClick={() =>
                  setSlide(
                    (slide + episode.Shots.length - 1) % episode.Shots.length,
                  )
                }
              >
                <ChevronLeft />
              </Button>
              <Button
                aria-label="Следующий кадр"
                onClick={() => setSlide((slide + 1) % episode.Shots.length)}
              >
                <ChevronRight />
              </Button>
            </div>
          )}
        </section>
      )}
      <section className={cx(styles.spotlight, styles.launch)}>
        <img className={styles.poster} src="/orbit.webp" alt="" />
        <div className={styles.featureCopy}>
          <div className={cx(layout.row, styles.eyebrow)}>
            <Sparkles />
            Новый проект
          </div>
          {project ? <h2>Новая история</h2> : <h1>Ваш первый сериал</h1>}
          <p>Начните с названия</p>
          <Button
            variant="primary"
            className={styles.cta}
            onClick={() => open("project")}
          >
            <Plus />
            Создать сериал
          </Button>
        </div>
      </section>
    </div>
  );
}
