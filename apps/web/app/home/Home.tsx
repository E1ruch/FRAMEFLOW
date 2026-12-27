import shell from "../shared/shell.module.css";
import styles from "./home.module.css";
import { Button, cx } from "../ui";
import { Menu, ArrowRight, CircleHelp } from "lucide-react";
import { useWorkspace } from "../model/workspace";
import { Brand, Account, ErrorNotice } from "../shared/Chrome";
import { ProjectRail } from "./ProjectRail";
import { Banners } from "./Banners";
import { QuickActions } from "./QuickActions";
import { EpisodeList } from "./EpisodeList";

export function Home() {
  const {
    navigation: { open, modal, project },
  } = useWorkspace();
  return (
    <>
      <header className={shell.header}>
        <Brand />
        <div className={styles.projectActions}>
          <Button
            className={cx(shell.mobile, styles.switch)}
            onClick={() => open("sections")}
          >
            <Menu />
            Меню
          </Button>
        </div>
        <Account />
        <Button
          className={styles.homeHelp}
          aria-label="Как работает демо"
          onClick={() => open("help")}
        >
          <CircleHelp />
        </Button>
      </header>
      <div className={styles.hub}>
        <aside className={styles.sidebar}>
          <ProjectRail />
        </aside>
        <main className={shell.main}>
          {!modal && <ErrorNotice />}
          <Banners />
          {project ? (
            <>
              <QuickActions />
              <EpisodeList />
            </>
          ) : (
            <Button className={styles.intro} onClick={() => open("help")}>
              <CircleHelp />
              Как создать первый кадр?
              <ArrowRight />
            </Button>
          )}
        </main>
      </div>
    </>
  );
}
