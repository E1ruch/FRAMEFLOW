import { ChevronDown, ArrowRight, CircleHelp, FolderOpen } from "lucide-react";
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
      <header>
        <Brand />
        <Account />
        <button
          className="homeHelp"
          aria-label="Как работает демо"
          onClick={() => open("help")}
        >
          <CircleHelp />
        </button>
      </header>
      <div className="hub">
        <ProjectRail />
        <main>
          {!modal && <ErrorNotice />}
          <button className="mobile switch" onClick={() => open("projects")}>
            <FolderOpen />
            Мои сериалы
            <ChevronDown />
          </button>
          <Banners />
          {project ? (
            <>
              <QuickActions />
              <EpisodeList />
            </>
          ) : (
            <button className="intro" onClick={() => open("help")}>
              <CircleHelp />
              Как создать первый кадр?
              <ArrowRight />
            </button>
          )}
        </main>
      </div>
    </>
  );
}
