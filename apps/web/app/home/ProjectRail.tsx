import Link from "next/link";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { GlassBadge } from "@/components/liquid-glass/glass-badge";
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
  plans: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="4" />
      <path d="M2 10H22" />
      <path className={styles.stripe} d="M6 15h4" />
    </>
  ),
  contacts: (
    <>
      <path d="M3 11.5C3 6 7 3 12 3S21 6 21 11.5 17 20 12 20Q10 20 8 19L3 21 4.5 16Q3 14 3 11.5Z" />
      {[8, 12, 16].map((x) => (
        <circle
          key={x}
          className={styles.dot}
          cx={x}
          cy="11.5"
          r="1.1"
          fill="currentColor"
          stroke="none"
        />
      ))}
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
          return home === inImages ? (
            <Button key={name} onClick={action}>
              <Icon name={name} />
              {label}
            </Button>
          ) : (
            <GlassButton
              key={name}
              aria-current="page"
              onClick={action}
              size="lg"
              icon={<Icon name={name} />}
              iconPosition="start"
              material="tinted"
              className="rounded-2xl bg-[#34452a] text-(--accent) border-0 justify-start! px-3! gap-3!"
            >
              {label}
            </GlassButton>
          );
        })}
        <Button onClick={createVideo}>
          <Icon name="video" />
          Видео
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
          <GlassBadge
            className="relative ml-auto bg-violet-600"
            speed={0.19}
            dotColor="#e0cdff"
          >
            Хит
          </GlassBadge>
        </Button>
      </div>
      <div>
        <Button onClick={() => open("plans")}>
          <Icon name="plans" />
          Тарифы
        </Button>
        <Link href="/contacts">
          <Icon name="contacts" />
          Контакты
        </Link>
      </div>
    </nav>
  );
}
