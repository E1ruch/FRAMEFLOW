import { useEffect, useRef } from "react";
import shell from "../shared/shell.module.css";
import styles from "./studio.module.css";
import { Button, cx } from "../ui";
import { ArrowLeft, Grid2X2, Play, History, Plus } from "lucide-react";
import { num } from "../model/media";
import { panelTitles, type PanelName } from "../model/panels";
import { useWorkspace } from "../model/workspace";
import { Brand, Account, ErrorNotice } from "../shared/Chrome";
import { Navigation, ModeSwitch } from "./Navigation";
import { ShotStrip } from "./ShotStrip";
import { Composer } from "./Composer";
import { Player } from "./Player";
import { CreateForm } from "../dialogs/Projects";
import { Library } from "../dialogs/Library";
import { Takes } from "../dialogs/Takes";
import { Wallet, Login, Help } from "../dialogs/AccountDialogs";

const panels = {
  project: CreateForm,
  episode: CreateForm,
  library: Library,
  preview: Player,
  takes: Takes,
  wallet: Wallet,
  login: Login,
  help: Help,
};

function EditorPanel({ name }: { name: PanelName }) {
  const { close } = useWorkspace();
  const Content = panels[name];
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (name !== "project" && name !== "episode")
      container.current?.focus({ preventScroll: true });
  }, [name]);
  return (
    <div
      ref={container}
      tabIndex={-1}
      className={cx(styles.panel, name === "preview" && styles.preview)}
    >
      {name !== "preview" && (
        <h2>
          <Button aria-label="Назад к работе" onClick={close}>
            <ArrowLeft />
          </Button>
          {panelTitles[name]}
        </h2>
      )}
      <Content />
    </div>
  );
}

export function Studio() {
  const {
    navigation: { open, project, episode, shotNumber, panel },
    commands: { busy },
    close,
  } = useWorkspace();
  const editing =
    project && (!panel || ["takes", "preview", "library"].includes(panel));
  const gridButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!panel) return;
    function escape(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !busy &&
        !document.fullscreenElement &&
        !document.querySelector('[role="menu"],[role="listbox"]')
      ) {
        close();
        gridButton.current?.focus();
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [panel, close, busy]);
  return (
    <>
      <aside className={cx(shell.aside, styles.sidebar)}>
        <Brand />
        <Navigation />
      </aside>
      <main className={cx(shell.main, styles.main)}>
        <header className={cx(shell.header, styles.header)}>
          {project ? (
            <div className={styles.crumb}>
              <span>{episode.Name}</span>
              <b>Кадр {num(shotNumber)}</b>
            </div>
          ) : (
            <strong>Frameflow</strong>
          )}
          {project && <ModeSwitch />}
          <Account />
        </header>
        <div className={styles.mobileNav}>
          <Navigation />
        </div>
        {project && (
          <div
            role="group"
            aria-label="Рабочая область"
            className={styles.views}
          >
            <Button ref={gridButton} aria-pressed={!panel} onClick={close}>
              <Grid2X2 />
              Кадры
            </Button>
            <Button
              aria-pressed={panel === "preview"}
              aria-label="Просмотр выбранного кадра"
              onClick={() => open("preview")}
            >
              <Play />
              Просмотр
            </Button>
            <Button
              aria-pressed={panel === "takes"}
              aria-label="История дублей"
              onClick={() => open("takes")}
            >
              <History />
              Дубли
            </Button>
          </div>
        )}
        <ErrorNotice />
        <div className={styles.viewport} key={panel}>
          {panel ? (
            <EditorPanel name={panel} />
          ) : project ? (
            <div className={styles.gridSurface}>
              <ShotStrip />
            </div>
          ) : (
            <div className={styles.panel}>
              <h1>Ваш первый сериал</h1>
              <p>Первая серия и первый кадр появятся автоматически.</p>
              <Button variant="primary" onClick={() => open("project")}>
                <Plus />
                Создать сериал
              </Button>
            </div>
          )}
        </div>
        {editing && (
          <div className={styles.dock}>
            <Composer />
          </div>
        )}
      </main>
    </>
  );
}
