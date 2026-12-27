import { useState } from "react";
import { type Input, type Take, type Shot, type ResponseData } from "./types";
import type { modes } from "./catalog";

type Draft = Input;

export function useDraft(
  storageKey: string,
  shot: Shot | undefined,
  take: Take | undefined,
  models: ResponseData["Models"],
) {
  const [tab, setTab] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const draftKey = storageKey + ":" + shot?.ID;
  function forEditor(value: Draft): Draft {
    if (!models.some((m) => m.ID === value.Model && m.Kind === "image"))
      return value;
    return {
      ...value,
      Model: models.find((m) => m.Kind === "video")!.ID,
      Format: "wide",
    };
  }
  const draft = forEditor(
    drafts[draftKey] ||
      JSON.parse(localStorage.getItem(draftKey) || "null") ||
      take?.Input || { Model: "cinema", Prompt: "", Format: "wide", Refs: [] },
  );
  const model = models.find((x) => x.ID === draft.Model) || models[0];
  const updateDraft = (change: Partial<Draft>) => {
    const next = forEditor({ ...draft, ...change });
    localStorage.setItem(draftKey, JSON.stringify(next));
    setDrafts((previous) => ({ ...previous, [draftKey]: next }));
  };
  const toggleReference = (n: number) =>
    updateDraft({
      Refs: draft.Refs.includes(n)
        ? draft.Refs.filter((i) => i !== n)
        : [...draft.Refs, n],
    });
  const selectMode = (kind: (typeof modes)[number]["kind"]) => {
    if (model.Kind !== kind)
      updateDraft({
        Model: models.find((x) => x.Kind === kind)!.ID,
        Format: "wide",
      });
  };

  return {
    draft,
    model,
    updateDraft,
    toggleReference,
    tab,
    setTab,
    selectMode,
  };
}
