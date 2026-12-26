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
    <div className="banners">
      {project && (
        <section className="spotlight" aria-label="Просмотр кадров">
          {poster && (
            <img className="poster" key={featured.ID} src={poster} alt="" />
          )}
          <div className="featureCopy">
            <div className="row eyebrow">
              <Clapperboard />В работе
            </div>
            <h1 title={project.Name}>{project.Name}</h1>
            <div className="row metadata" aria-live="polite">
              <span>{episode.Name}</span> <i /> Кадр {num(featuredIndex + 1)}
            </div>
            <button className="primary" onClick={() => openStudio()}>
              {slide ? "Открыть кадр" : "Продолжить"} <ArrowRight />
            </button>
          </div>
          {episode.Shots.length > 1 && (
            <div className="row paging">
              <button
                aria-label="Предыдущий кадр"
                onClick={() =>
                  setSlide(
                    (slide + episode.Shots.length - 1) % episode.Shots.length,
                  )
                }
              >
                <ChevronLeft />
              </button>
              <button
                aria-label="Следующий кадр"
                onClick={() => setSlide((slide + 1) % episode.Shots.length)}
              >
                <ChevronRight />
              </button>
            </div>
          )}
        </section>
      )}
      <section className="spotlight launch">
        <img className="poster" src="/orbit.webp" alt="" />
        <div className="featureCopy">
          <div className="row eyebrow">
            <Sparkles />
            Новый проект
          </div>
          {project ? <h2>Новая история</h2> : <h1>Ваш первый сериал</h1>}
          <p>Начните с названия</p>
          <button className="primary" onClick={() => open("project")}>
            <Plus />
            Создать сериал
          </button>
        </div>
      </section>
    </div>
  );
}
