import { useState } from "react";
import shell from "../shared/shell.module.css";
import styles from "./player.module.css";
import { Button } from "../ui";
import {
  Clapperboard,
  ChevronRight,
  Menu,
  LayoutGrid,
  PanelsTopLeft,
} from "lucide-react";
import { num } from "../model/media";
import { InspectorHistory } from "./InspectorHistory";
import { useWorkspace } from "../model/workspace";
import { Brand, Account, ErrorNotice } from "../shared/Chrome";
import { Navigation } from "./Navigation";
import { Player } from "./Player";
import { ShotStrip } from "./ShotStrip";
import { Composer } from "./Composer";

export function Studio() {
  const [grid, setGrid] = useState(false);
  const {
    navigation: { open, episode, shot, shotNumber, modal, openHappyWan },
  } = useWorkspace();
  return (
    <>
      <aside className={shell.aside}>
        <Brand />
        <Navigation />
      </aside>
      <main className={shell.main}>
        <header className={shell.header}>
          <Button
            className={shell.mobile}
            onClick={() => open("menu")}
            aria-label="Меню"
          >
            <Menu />
          </Button>
          <div className={shell.crumb}>
            <Clapperboard />
            {episode?.Name || "Мои сериалы"}
          </div>
          {shot && (
            <>
              <ChevronRight />
              <b>Кадр {num(shotNumber)}</b>
            </>
          )}

          <Button
            className={styles.view}
            aria-pressed={grid}
            aria-label="Сетка кадров"
            title={grid ? "Вернуться к плееру" : "Показать сетку кадров"}
            onClick={() => setGrid(!grid)}
          >
            {grid ? <PanelsTopLeft /> : <LayoutGrid />}
            <span>{grid ? "Плеер" : "Сетка"}</span>
          </Button>
          <Account />
        </header>
        {!modal && <ErrorNotice />}
        <div className={styles.canvas}>
          <section className={styles.editorColumn} aria-label="Рабочая область">
            <div className={styles.panelHeading}>
              <span>{grid ? "Раскадровка" : "Предпросмотр"} <small>Демо</small></span>
              <span>{episode.Shots.length} кадров</span>
            </div>
            {!grid && <Player />}
            <div className={styles.timelineLabel}>Кадры серии</div>
            <ShotStrip grid={grid} onSelect={() => setGrid(false)} />
          </section>
          <aside className={styles.inspector} aria-label="Инспектор кадра">
            <div className={styles.panelHeading}>
              <span>Генерация</span>
              <Button className={styles.switchMode} onClick={openHappyWan}>HappyWan API <ChevronRight size={14} /></Button>
            </div>
            <Composer onRun={() => setGrid(false)} />
            <InspectorHistory />
          </aside>
        </div>
      </main>
    </>
  );
}
