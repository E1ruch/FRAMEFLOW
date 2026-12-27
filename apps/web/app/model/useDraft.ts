import { useState } from "react";
import { type Input, type Take, type Shot, type ResponseData } from "./types";
import type { Mode } from "./catalog";

export function useDraft(
  storageKey: string,
  shot: Shot | undefined,
  take: Take | undefined,
  models: ResponseData["Models"],
) {
  const [tab, setTab] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Input>>({});
  const draftKey = storageKey + ":" + shot?.ID;
  const draft: Input = drafts[draftKey] ||
    JSON.parse(localStorage.getItem(draftKey) || "null") ||
    take?.Input || { Model: "cinema", Prompt: "", Format: "wide", Refs: [] };
  const model = models.find((x) => x.ID === draft.Model) || models[0];
  const updateDraft = (change: Partial<Input>) => {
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
    const image = models.find((item) => item.Kind === "image");
    if (image)
      localStorage.setItem(
        storageKey + ":" + shotId,
        JSON.stringify({
          Model: image.ID,
          Format: "wide",
          Prompt: "",
          Refs: [],
        }),
      );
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
