import { useState } from "react";
import { type Project } from "./types";
import { type PanelName } from "./panels";
import { resolveSelection } from "./selection";

export function useNavigation(storageKey: string, projects: Project[]) {
  const [panel, open] = useState<PanelName | "">("");
  const [viewedId, setViewedTake] = useState("");
  const [selection, setSelection] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem(storageKey) || "[]"),
  );
  const current = resolveSelection(projects, selection, viewedId);
  function navigate(ids: string[]) {
    localStorage.setItem(storageKey, JSON.stringify(ids));
    setSelection(ids);
    setViewedTake("");
    open("");
  }
  function selectProject(next: Project) {
    if (next !== current.project) navigate([next.ID]);
  }
  return {
    ...current,
    projects,
    panel,
    open,
    navigate,
    selectProject,
    setViewedTake,
  };
}
