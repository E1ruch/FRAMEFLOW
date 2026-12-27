import { useCharacters } from "./characters";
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
  const characters = useCharacters(storageKey);
  const [tab, setTab] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [modesByDraft,setModesByDraft]=useState<Record<string,"video"|"voice">>({});
  const draftKey = storageKey + ":" + shot?.ID;
  function forEditor(value: Draft): Draft {
    if(!legacy)return {...value,Model:"",Refs:[]};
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
        : { Model: legacy ? (models.find(m=>m.Kind==="video")?.ID||"cinema") : "", Prompt: "", Format: "wide", Refs: [] }),
  );
  const model = legacy ? (models.find((x) => x.ID === draft.Model) || models[0]) : undefined;
  const fallbackKind=modesByDraft[draftKey] || (localStorage.getItem(draftKey+":kind")==="voice"?"voice":"video");
  const kind=model?.Kind==="voice"?"voice":model?.Kind==="video"?"video":fallbackKind;
  const graphic =
    kind === "video"
      ? graphics.find((item) => item.id === draft.graphic)
      : undefined;
  const ids = draft.characterIds ?? [];
  const cast =
    kind === "video"
      ? ids.flatMap(
          (id) => characters.items.find((item) => item.id === id) ?? [],
        )
      : [];
  const castPending =
    kind === "video" && ids.length > 0 && characters.status !== "ready";
  const promptSuffix =
    cast
      .map(
        (item) =>
          "\n\nПерсонаж: " +
          item.name +
          (item.description ? ". " + item.description : ""),
      )
      .join("") + (graphic ? styleLine(graphic) : "");
  const updateDraft = (change: Partial<Draft>) => {
    const next = forEditor({ ...draft, ...change });
    localStorage.setItem(draftKey, JSON.stringify(next));
    setDrafts((previous) => ({ ...previous, [draftKey]: next }));
  };
  const toggleCharacter = (id: string) => {
    const current = cast.map((item) => item.id);
    updateDraft({
      characterIds: current.includes(id)
        ? current.filter((key) => key !== id)
        : [...current, id],
    });
  };
  const toggleReference = (n: number) =>
    updateDraft({
      Refs: draft.Refs.includes(n)
        ? draft.Refs.filter((i) => i !== n)
        : [...draft.Refs, n],
    });
  const selectMode = (kind: (typeof modes)[number]["kind"]) => {
    if(!legacy){
      setModesByDraft(previous=>({...previous,[draftKey]:kind}));
      localStorage.setItem(draftKey+":kind",kind);
      return;
    }
    if (model?.Kind !== kind) {
      const next=models.find(x=>x.Kind===kind);
      if(next)updateDraft({Model:next.ID,Format:"wide"});
    }
  };

  return {
    draft,
    characters,
    cast,
    castPending,
    toggleCharacter,
    graphic,
    promptSuffix,
    model, kind,
    updateDraft,
    toggleReference,
    tab,
    setTab,
    selectMode,
  };
}
