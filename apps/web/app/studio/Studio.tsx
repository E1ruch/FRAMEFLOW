import shell from "../shared/shell.module.css";
import styles from "./studio.module.css";
import { Button, cx } from "../ui";
import { ChevronRight, Menu, Play, History } from "lucide-react";
import { num } from "../model/media";
import { useWorkspace } from "../model/workspace";
import { Brand, Account, ErrorNotice } from "../shared/Chrome";
import { Navigation, ModeSwitch } from "./Navigation";
import { ShotStrip } from "./ShotStrip";
import { Composer } from "./Composer";

export function Studio() {
  const {
    navigation: { open, episode, shotNumber, modal },
  } = useWorkspace();
  return (
    <>
      <aside className={cx(shell.aside, styles.sidebar)}>
        <Brand />
        <Navigation />
      </aside>
      <main className={cx(shell.main, styles.main)}>
        <header className={cx(shell.header, styles.header)}>
          <Button className={shell.mobile} onClick={() => open("menu")} aria-label="Меню"><Menu /></Button>
          <div className={styles.crumb}>
            <span>{episode.Name}</span><ChevronRight size={13} /><b>Кадр {num(shotNumber)}</b>
          </div>
          <div className={styles.headerActions}>
            <Button className={styles.iconButton} aria-label="Просмотр выбранного кадра" title="Просмотр выбранного кадра" onClick={() => open("preview")}><Play size={16}/></Button>
            <Button className={styles.iconButton} aria-label="История дублей" title="История дублей" onClick={() => open("takes")}><History size={17}/></Button>
          </div>
          <Account />
        </header>
        <div className={styles.mobileModes}><ModeSwitch /></div>
        {!modal && <ErrorNotice />}
        <div className={styles.viewport}>
          <div className={styles.gridSurface}><ShotStrip /></div>
        </div>
        <div className={styles.dock}>
          <Composer onRun={() => {}} />
        </div>
      </main>
    </>
  );
}
