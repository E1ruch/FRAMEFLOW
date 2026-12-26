import { useState, useEffect } from "react";
import { type Project } from "./types";
import { type DialogName } from "./dialogs";
import { resolveSelection } from "./selection";

export function useNavigation(storageKey: string, projects: Project[]) {
  const [modal, open] = useState<DialogName | "">("");
  const [viewedId, setViewedTake] = useState("");
  const [selection, setSelection] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem(storageKey) || "[]"),
  );
  const [editing, setEditing] = useState(() => location.search === "?studio");
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    const sync = () => {
      setEditing(location.search === "?studio");
      setSlide(0);
      open("");
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const current = resolveSelection(projects, selection, viewedId);
  const inStudio = editing && !!current.project;
  const goHome = () => {
    if (editing) window.history.pushState(null, "", "/");
    setEditing(false);
    setSlide(0);
    open("");
  };
  const navigate = (ids: string[], enter = true) => {
    if (enter && !editing) window.history.pushState(null, "", "?studio");
    setEditing(enter);
    setSlide(0);
    localStorage.setItem(storageKey, JSON.stringify(ids));
    setSelection(ids);
    setViewedTake("");
    open("");
  };

  const { project, episode, shot, shotNumber } = current;
  const featuredIndex = episode
    ? (shotNumber - 1 + slide) % episode.Shots.length
    : 0;
  const featured = episode?.Shots[featuredIndex];
  function openStudio(panel?: DialogName) {
    navigate([project.ID, episode.ID, featured.ID]);
    if (panel) open(panel);
  }
  function selectProject(next: Project) {
    navigate(
      next === project ? [project.ID, episode.ID, shot.ID] : [next.ID],
      inStudio,
    );
  }
  return {
    ...current,
    featuredIndex,
    featured,
    openStudio,
    selectProject,
    projects,
    modal,
    open,
    inStudio,
    goHome,
    navigate,
    slide,
    setSlide,
    setViewedTake,
  };
}
