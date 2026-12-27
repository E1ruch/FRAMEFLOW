import shell from "../shared/shell.module.css";
import { Button, cx } from "../ui";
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
  Sparkles,
} from "lucide-react";
import { tabs, groups } from "../model/catalog";
import { selectedTake, cover } from "../model/media";
import { useWorkspace, useEditor } from "../model/workspace";

export function Navigation() {
  const { setTab } = useEditor();
  const {
    navigation: { project, episode, goHome, open, navigate, openHappyWan, openImages },
  } = useWorkspace();
  return (
    <>
      <Button className={cx(shell.side, shell.mobile)} onClick={goHome}>
        <ChevronLeft />
        На главную
      </Button>
      <Button className={shell.project} onClick={() => open("projects")}>
        <span className={shell.projectIcon}>
          <Clapperboard />
        </span>
        <b>{project?.Name || "Мои сериалы"}</b>
        <ChevronDown />
      </Button>
      {project && (
        <>
          <div className={shell.heading}>
            Серии
            <Button aria-label="Новая серия" onClick={() => open("episode")}>
              <Plus />
            </Button>
          </div>
          <div className={shell.episodes}>
            {project.Episodes.map((x) => (
              <Button
                key={x.ID}
                className={cx(shell.episode, episode === x && shell.active)}
                aria-current={episode === x ? "true" : undefined}
                onClick={() => navigate([project.ID, x.ID, x.Shots[0].ID])}
              >
                {cover(selectedTake(x.Shots[0])) ? (
                  <img alt="" src={cover(selectedTake(x.Shots[0]))} />
                ) : (
                  <Film />
                )}
                <span>{x.Name}</span>
                <small>{x.Shots.length}</small>
              </Button>
            ))}
          </div>
          <div className={shell.heading}>Материалы</div>
          {tabs.map((name, i) => {
            const Icon = [Users, MapPin, Shirt][i];
            return (
              <Button
                key={i}
                className={shell.side}
                onClick={() => {
                  setTab(i);
                  open("library");
                }}
              >
                <Icon />
                {name}
                <small>{groups[i].length}</small>
              </Button>
            );
          })}
        </>
      )}
      <div className={shell.bottom}>
        <Button className={shell.side} onClick={openHappyWan}>
          <Sparkles /> HappyWan <small>API</small>
        </Button>
        <Button className={shell.side} onClick={openImages}>
          <Film /> Картинки
        </Button>
        <Button className={shell.side} onClick={() => open("help")}>
          <CircleHelp />
          Как это работает
        </Button>
        <Button className={shell.side} onClick={() => open("projects")}>
          <FolderOpen />
          Мои сериалы
        </Button>
      </div>
    </>
  );
}
