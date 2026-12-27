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
  const [screen, setScreen] = useState(() => location.search);
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    const sync = () => {
      setScreen(location.search);
      setSlide(0);
      open("");
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const current = resolveSelection(projects, selection, viewedId);
  const inImages = screen === "?image";
  const inHappyWan = screen === "?happywan";
  const inStudio = screen === "?studio" && !!current.project;
  function show(next: string) {
    if (screen !== next) window.history.pushState(null, "", next || "/");
    setScreen(next);
    setSlide(0);
    open("");
  }
  const goHome = () => show("");
  const navigate = (ids: string[], enter: boolean | "image" = true) => {
    show(enter === "image" ? "?image" : enter ? "?studio" : "");
    localStorage.setItem(storageKey, JSON.stringify(ids));
    setSelection(ids);
    setViewedTake("");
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
  const inlineForm =
    !inStudio &&
    !inImages &&
    !inHappyWan &&
    (modal === "project" || modal === "episode")
      ? modal
      : "";
  return {
    ...current,
    inlineForm,
    featuredIndex,
    featured,
    openStudio,
    selectProject,
    projects,
    modal,
    open,
    inStudio,
    inImages,
    inHappyWan,
    openHappyWan: () => show("?happywan"),
    openImages: () => show("?image"),
    goHome,
    navigate,
    slide,
    setSlide,
    setViewedTake,
  };
}
