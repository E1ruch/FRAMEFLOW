import shell from "../shared/shell.module.css";
import styles from "./home.module.css";
import { Button } from "../ui";
import { Plus } from "lucide-react";
import { useWorkspace } from "../model/workspace";
import { Brand, Account, ErrorNotice } from "../shared/Chrome";
import { ProjectRail } from "./ProjectRail";
import { Banners } from "./Banners";
import { CreateForm } from "../dialogs/Projects";
import { EpisodeList } from "./EpisodeList";

export function Home() {
  const {
    navigation: { open, modal, project, inlineForm },
  } = useWorkspace();
  return (
    <>
      <header className={shell.header}>
        <Brand />
        <Account />
      </header>
      <div className={styles.hub}>
        <aside>
          <ProjectRail />
        </aside>
        <main className={shell.main}>
          {(!modal || inlineForm) && <ErrorNotice />}
          {inlineForm && (
            <div className={styles.create} key={inlineForm}>
              <h2>
                {inlineForm === "episode" ? "Новая серия" : "Новый сериал"}
              </h2>
              <CreateForm />
            </div>
          )}
          {project ? (
            <>
              <Banners />
              <EpisodeList />
            </>
          ) : (
            !inlineForm && (
              <section className={styles.empty}>
                <h1>Ваш первый сериал</h1>
                <p>
                  Придумайте название. Первая серия и первый кадр появятся
                  автоматически.
                </p>
                <Button variant="primary" onClick={() => open("project")}>
                  <Plus />
                  Создать сериал
                </Button>
              </section>
            )
          )}
        </main>
      </div>
    </>
  );
}
