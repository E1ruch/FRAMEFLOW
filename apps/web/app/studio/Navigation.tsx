import {
  Clapperboard,
  ChevronDown,
  Plus,
  Users,
  MapPin,
  Shirt,
  ChevronLeft,
  CircleHelp,
  Film,
  FolderOpen,
} from "lucide-react";
import { tabs, groups } from "../model/catalog";
import { selectedTake, cover } from "../model/media";
import { useWorkspace, useEditor } from "../model/workspace";

export function Navigation() {
  const { setTab } = useEditor();
  const {
    navigation: { project, episode, goHome, open, navigate },
  } = useWorkspace();
  return (
    <>
      <button className="side mobile" onClick={goHome}>
        <ChevronLeft />
        На главную
      </button>
      <button className="project" onClick={() => open("projects")}>
        <span className="projectIcon">
          <Clapperboard />
        </span>
        <b>{project?.Name || "Мои сериалы"}</b>
        <ChevronDown />
      </button>
      {project && (
        <>
          <div className="heading">
            Серии
            <button aria-label="Новая серия" onClick={() => open("episode")}>
              <Plus />
            </button>
          </div>
          <div className="episodes">
            {project.Episodes.map((x) => (
              <button
                key={x.ID}
                className={"episode " + (episode === x ? "active" : "")}
                onClick={() => navigate([project.ID, x.ID, x.Shots[0].ID])}
              >
                {cover(selectedTake(x.Shots[0])) ? (
                  <img alt="" src={cover(selectedTake(x.Shots[0]))} />
                ) : (
                  <Film />
                )}
                <span>{x.Name}</span>
                <small>{x.Shots.length}</small>
              </button>
            ))}
          </div>
          <div className="heading">Материалы</div>
          {tabs.map((name, i) => {
            const Icon = [Users, MapPin, Shirt][i];
            return (
              <button
                key={i}
                className="side"
                onClick={() => {
                  setTab(i);
                  open("library");
                }}
              >
                <Icon />
                {name}
                <small>{groups[i].length}</small>
              </button>
            );
          })}
        </>
      )}
      <div className="bottom">
        <button className="side" onClick={() => open("help")}>
          <CircleHelp />
          Как это работает
        </button>
        <button className="side" onClick={() => open("projects")}>
          <FolderOpen />
          Мои сериалы
        </button>
      </div>
    </>
  );
}
