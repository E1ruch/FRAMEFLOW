import { useMaterials, type Material } from "./materials";
import { useState } from "react";
import { type Take, type Shot, type ResponseData } from "./types";
import type { modes } from "./catalog";

import {
  graphics,
  fromTake,
  styleLine,
  type VideoDraft as Draft,
} from "./graphics";

export function useDraft(
  storageKey: string,
  shot: Shot | undefined,
  take: Take | undefined,
  models: ResponseData["Models"],
  legacy: boolean,
) {
  const characters = useMaterials(storageKey, "characters");
  const locations = useMaterials(storageKey, "locations");
  const [tab, setTab] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [modesByDraft, setModesByDraft] = useState<
    Record<string, "video" | "voice">
  >({});
  const draftKey = storageKey + ":" + shot?.ID;
  function forEditor(value: Draft): Draft {
    if (!legacy) return { ...value, Model: "", Refs: [] };
    if (!models.some((m) => m.ID === value.Model && m.Kind === "image"))
      return value;
    return {
      ...value,
      Model: models.find((m) => m.Kind === "video")?.ID || "",
      Format: "wide",
    };
  }
  const draft = forEditor(
    drafts[draftKey] ||
      JSON.parse(localStorage.getItem(draftKey) || "null") ||
      (take
        ? fromTake(take)
        : {
            Model: legacy
              ? models.find((m) => m.Kind === "video")?.ID || "cinema"
              : "",
            Prompt: "",
            Format: "wide",
            Refs: [],
          }),
  );
  const model = legacy
    ? models.find((x) => x.ID === draft.Model) || models[0]
    : undefined;
  const fallbackKind =
    modesByDraft[draftKey] ||
    (localStorage.getItem(draftKey + ":kind") === "voice" ? "voice" : "video");
  const kind =
    model?.Kind === "voice"
      ? "voice"
      : model?.Kind === "video"
        ? "video"
        : fallbackKind;
  const graphic =
    kind === "video"
      ? graphics.find((item) => item.id === draft.graphic)
      : undefined;
  function selected(items: Material[], ids: string[] = []) {
    if (kind !== "video" || !ids.length) return [];
    const byId = new Map(items.map((item) => [item.id, item]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }
  const cast = selected(characters.items, draft.characterIds);
  const places = selected(locations.items, draft.locationIds);
  const waitingFor = [
    draft.characterIds?.length && characters.status,
    draft.locationIds?.length && locations.status,
  ];
  const materialsPending =
    kind === "video" &&
    (waitingFor.includes("loading") || waitingFor.includes("error"));
  const materialsError = waitingFor.includes("error");
  const materialLines = (label: string, items: Material[]) =>
    items
      .map(
        (item) =>
          "\n\n" +
          label +
          ": " +
          item.name +
          (!draft.namesOnly && item.description ? ". " + item.description : ""),
      )
      .join("");
  const promptSuffix =
    materialLines("Персонаж", cast) +
    materialLines("Локация", places) +
    (graphic ? styleLine(graphic) : "");
  const updateDraft = (change: Partial<Draft>) => {
    const next = forEditor({ ...draft, ...change });
    localStorage.setItem(draftKey, JSON.stringify(next));
    setDrafts((previous) => ({ ...previous, [draftKey]: next }));
  };
  const setCast = (characterIds: string[]) => updateDraft({ characterIds });
  const setPlaces = (locationIds: string[]) => updateDraft({ locationIds });
  const toggleReference = (n: number) =>
    updateDraft({
      Refs: draft.Refs.includes(n)
        ? draft.Refs.filter((i) => i !== n)
        : [...draft.Refs, n],
    });
  const selectMode = (kind: (typeof modes)[number]["kind"]) => {
    if (!legacy) {
      setModesByDraft((previous) => ({ ...previous, [draftKey]: kind }));
      localStorage.setItem(draftKey + ":kind", kind);
      return;
    }
    if (model?.Kind !== kind) {
      const next = models.find((x) => x.Kind === kind);
      if (next) updateDraft({ Model: next.ID, Format: "wide" });
    }
  };

  return {
    draft,
    characters,
    cast,
    locations,
    places,
    setPlaces,
    setCast,
    materialsPending,
    materialsError,
    graphic,
    promptSuffix,
    model,
    kind,
    updateDraft,
    toggleReference,
    tab,
    setTab,
    selectMode,
  };
}
