import dynamic from "next/dynamic";
import type { Scene } from "../happywan/scene";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import shell from "../shared/shell.module.css";
import styles from "./studio.module.css";
import { Button, cx } from "../ui";
import {
  ArrowLeft,
  Grid2X2,
  Play,
  History,
  Plus,
  X,
  Clapperboard,
  FolderPlus,
  Pencil,
  LibraryBig,
  UserRound,
  Coins,
  CircleHelp,
} from "lucide-react";
import { num } from "../model/media";
import dialogStyles from "../dialogs/dialogs.module.css";
import { panelTitles } from "../model/panels";
import { useWorkspace, useEditor } from "../model/workspace";
import { Brand, Account, ErrorNotice } from "../shared/Chrome";
import { Navigation, ModeSwitch } from "./Navigation";
import { ShotStrip } from "./ShotStrip";
import { SpeechComposer } from "./SpeechComposer";
import { Composer } from "./Composer";
import { Player } from "./Player";
import { CreateForm, EditForm } from "../dialogs/Projects";
import { Library } from "../dialogs/Library";
import { Takes } from "../dialogs/Takes";
import { Wallet, Login, Help } from "../dialogs/AccountDialogs";

const Video = dynamic(() => import("../happywan/HappyWanWorkspace").then(module => module.HappyWanWorkspace), { ssr: false });

const panels = {
  editProject: EditForm,
  editEpisode: EditForm,
  project: CreateForm,
  episode: CreateForm,
  library: Library,
  preview: Player,
  takes: Takes,
  wallet: Wallet,
  login: Login,
  help: Help,
};

const icons = {
  editProject: Pencil,
  editEpisode: Pencil,
  project: FolderPlus,
  episode: Clapperboard,
  library: LibraryBig,
  login: UserRound,
  wallet: Coins,
  help: CircleHelp,
};
type ModalName = keyof typeof icons;

function StudioDialog({ name }: { name: ModalName }) {
  const {
    close,
    legacy,
    commands: { busy: sending },
  } = useWorkspace();
  const { characters, locations } = useEditor();
  const busy = sending || characters.processing || locations.processing;
  const dialog = useRef<HTMLDialogElement>(null);
  const Content = panels[name];
  const Icon = icons[name];
  useLayoutEffect(() => {
    const element = dialog.current!;
    document
      .querySelectorAll<HTMLMediaElement>("main video, main audio")
      .forEach((media) => media.pause());
    element.showModal();
    const input = element.querySelector<HTMLInputElement>('input[name="name"]');
    input?.focus();
    input?.select();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      className={cx(
        dialogStyles.modal,
        name === "library" && dialogStyles.library,
      )}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) close();
      }}
    >
      <div className={dialogStyles.body}>
        <div className={dialogStyles.heading}>
          <Icon size={20} />
          <h2 id="dialog-title">
            {name === "login" && !legacy ? "Профиль" : panelTitles[name]}
          </h2>
          <Button aria-label="Закрыть" disabled={busy} onClick={close}>
            <X />
          </Button>
        </div>
        <ErrorNotice />
        <Content />
      </div>
    </dialog>
  );
}

function EditorPanel({ name }: { name: "preview" | "takes" }) {
  const { close } = useWorkspace();
  const Content = panels[name];
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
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
  const [scene, setScene] = useState<Scene>();
  const {
    session, unauthorized, legacy,
    navigation: { open, project, episode, shot, shotNumber, view, modal },
    commands: { busy },
    close,
  } = useWorkspace();
  const {kind} = useEditor();
  const gridButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (scene || !view || modal) return;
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
  }, [view, modal, close, busy, scene]);
  if (scene) return (
    <div style={{gridColumn:"1/-1", minWidth:0, height:"100dvh", overflow:"auto"}}>
      <Video account={!legacy} accountID={session.user?.id} onUnauthorized={unauthorized} scene={scene} onBack={() => setScene(undefined)} />
    </div>
  );
  return (
    <>
      <aside className={cx(shell.aside, styles.sidebar)}>
        <Brand />
        <Navigation />
      </aside>
      <main className={cx(shell.main, styles.main)}>
        <header className={cx(shell.header, styles.header)}>
          {episode ? (
            <div className={styles.crumb}>
              <b>Кадр {num(shotNumber)}</b>
            </div>
          ) : (
            <strong>Frameflow</strong>
          )}
          {episode && <ModeSwitch />}
          <Account />
        </header>
        <div className={styles.mobileNav}>
          <Navigation />
        </div>
        {episode && (
          <div
            role="group"
            aria-label="Рабочая область"
            className={styles.views}
          >
            <h1 title={episode.Name}>{episode.Name}</h1>
            <Button ref={gridButton} aria-pressed={!view} onClick={close}>
              <Grid2X2 />
              Кадры
            </Button>
            <Button
              aria-pressed={view === "preview"}
              aria-label="Просмотр выбранного кадра"
              onClick={() => open("preview")}
            >
              <Play />
              Просмотр
            </Button>
            <Button
              aria-pressed={view === "takes"}
              aria-label="История дублей"
              onClick={() => open("takes")}
            >
              <History />
              Дубли
            </Button>
          </div>
        )}
        {!modal && <ErrorNotice />}
        <div className={styles.viewport} key={view}>
          {view && episode ? (
            <EditorPanel name={view} />
          ) : episode ? (
            <div className={styles.gridSurface}>
              <ShotStrip />
            </div>
          ) : (
            <div className={styles.panel}>
              {project ? (
                <>
                  <h1>В сериале пока нет серий</h1>
                  <Button variant="primary" onClick={() => open("episode")}>
                    <Plus />Создать серию
                  </Button>
                </>
              ) : (
                <>
                  <h1>Ваш первый сериал</h1>
                  <p>Первая серия и первый кадр появятся автоматически.</p>
                  <Button variant="primary" onClick={() => open("project")}>
                    <Plus />
                    Создать сериал
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
        {episode && (
          <div className={styles.dock}>
            {!legacy && kind==="voice" ? <SpeechComposer key={shot.ID}/> : <Composer onVideo={setScene} />}
          </div>
        )}
      </main>
      {modal && (modal !== "editEpisode" || episode) && (modal !== "editProject" || project) && (
        <StudioDialog key={modal === "editEpisode" ? episode.ID : modal === "editProject" ? project.ID : modal} name={modal} />
      )}
    </>
  );
}
