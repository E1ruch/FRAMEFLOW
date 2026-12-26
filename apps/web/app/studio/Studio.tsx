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
import { useWorkspace } from "../model/workspace";
import { Brand, Account, ErrorNotice } from "../shared/Chrome";
import { Navigation } from "./Navigation";
import { Player } from "./Player";
import { ShotStrip } from "./ShotStrip";
import { Composer } from "./Composer";

export function Studio() {
  const [grid, setGrid] = useState(false);
  const {
    navigation: { open, episode, shot, shotNumber, modal },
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
          {!grid && <Player />}
          <ShotStrip grid={grid} onSelect={() => setGrid(false)} />
          <Composer onRun={() => setGrid(false)} />
        </div>
      </main>
    </>
  );
}
