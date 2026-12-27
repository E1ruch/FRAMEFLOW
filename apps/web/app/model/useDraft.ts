import { useState } from "react";
import { type Input, type Take, type Shot, type ResponseData } from "./types";
import type { Mode } from "./catalog";

type Draft = Input & { style?: string; count?: number };

export function useDraft(
  storageKey: string,
  shot: Shot | undefined,
  take: Take | undefined,
  models: ResponseData["Models"],
  inImages: boolean,
) {
  const [tab, setTab] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const imageKey = (id?: string) => storageKey + ":image:" + (id || "new");
  const draftKey = inImages ? imageKey(shot?.ID) : storageKey + ":" + shot?.ID;
  const initial = inImages
    ? {
        Model: models.find((m) => m.Kind === "image")!.ID,
        Format: "1:1",
        Prompt: "",
        Refs: [],
      }
    : take?.Input;
  const draft: Draft = drafts[draftKey] ||
    JSON.parse(localStorage.getItem(draftKey) || "null") ||
    initial || { Model: "cinema", Prompt: "", Format: "wide", Refs: [] };
  const model = models.find((x) => x.ID === draft.Model) || models[0];
  const updateDraft = (change: Partial<Draft>) => {
    const next = { ...draft, ...change };
    localStorage.setItem(draftKey, JSON.stringify(next));
    setDrafts((previous) => ({ ...previous, [draftKey]: next }));
  };
  const toggleReference = (n: number) =>
    updateDraft({
      Refs: draft.Refs.includes(n)
        ? draft.Refs.filter((i) => i !== n)
        : [...draft.Refs, n],
    });
  const selectMode = (kind: Mode) => {
    if (model.Kind !== kind)
      updateDraft({
        Model: models.find((x) => x.Kind === kind)!.ID,
        Format: "wide",
      });
  };

  function startImage(shotId: string) {
    localStorage.setItem(imageKey(shotId), JSON.stringify(draft));
    localStorage.removeItem(imageKey());
    setDrafts((previous) => {
      const next = { ...previous };
      delete next[imageKey()];
      return next;
    });
  }
  return {
    startImage,
    draft,
    model,
    updateDraft,
    toggleReference,
    tab,
    setTab,
    selectMode,
  };
}
