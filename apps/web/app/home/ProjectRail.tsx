import { Sparkles } from "lucide-react";
import { Button } from "../ui";
import { useWorkspace, useEditor } from "../model/workspace";
import styles from "./rail.module.css";

const icons = {
  home: (
    <>
      <path d="M3 10Q3 9 4 8L10 3.5Q12 2 14 3.5L20 8Q21 9 21 10V18Q21 21 18 21H6Q3 21 3 18Z" />
      <path className={styles.door} d="M9 21V15Q9 13 11 13H13Q15 13 15 15V21" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle
        className={styles.sun}
        cx="8.5"
        cy="8.5"
        r="1.6"
        fill="currentColor"
        stroke="none"
      />
      <path d="m3.5 17 4-4q1-1 2 0l2 2 4.5-5q1-1 2 0l3 3.2" />
    </>
  ),
  video: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="4.5" />
      <path
        className={styles.play}
        d="M10 9 15 12 10 15Z"
        fill="currentColor"
      />
    </>
  ),
  series: (
    <>
      <path d="M3 10H21V18Q21 21 18 21H6Q3 21 3 18Z" />
      <g className={styles.clap}>
        <path d="m3 10-.6-3Q2 5 4 4.7L18 2Q20 1.7 20.4 3.7L21 6.5Z M7 4.2l3 4.4m3-5.5 3 4.3" />
      </g>
    </>
  ),

};

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  );
}

export function ProjectRail() {
  const {
    navigation: {
      inImages,
      inHappyWan,
      openHappyWan,
      projects,
      goHome,
      openImages,
      open,
      project,
      episode,
      shot,
      navigate,
    },
  } = useWorkspace();
  const { selectMode } = useEditor();
  function createVideo() {
    if (!project) return open("project");
    selectMode("video");
    navigate([project.ID, episode.ID, shot.ID]);
  }
  return (
    <nav className={styles.rail} aria-label="Разделы">
      <div>
        {(["home", "image"] as const).map((name) => {
          const home = name === "home";
          const action = home ? goHome : openImages;
          const label = home ? "Главная" : "Картинка";
          const active = !inHappyWan && (home ? !inImages : inImages);
          return (
            <Button key={name} onClick={action} aria-current={active ? "page" : undefined}>
              <Icon name={name} />
              {label}
            </Button>
          );
        })}
        <Button onClick={createVideo}>
          <Icon name="video" />
          Видео
        </Button>
        <Button onClick={openHappyWan} aria-current={inHappyWan ? "page" : undefined}>
          <Sparkles size={20} />
          HappyWan
          <small className={styles.mode}>API</small>
        </Button>
      </div>
      <div>
        <Button
          className={styles.projects}
          onClick={() => open("projects")}
          aria-label="Мои сериалы"
        >
          <Icon name="series" />
          <span>Мои сериалы</span>
        </Button>
        {projects.map((p) => (
          <Button className={styles.projectLink} key={p.ID} onClick={() => navigate([p.ID], true)} title={p.Name}>
            <span className={styles.projectDot} aria-hidden="true" />
            <span>{p.Name}</span>
          </Button>
        ))}
      </div>
    </nav>
  );
}
