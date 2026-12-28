import type { Input, Take } from "./types";

export const graphics = [
  { id: "realism", name: "Реализм", detail: "Естественный свет и фактуры" },
  { id: "anime", name: "Аниме", detail: "Чёткие контуры и плоские тени" },
  { id: "render", name: "3D-анимация", detail: "Объёмные формы и мягкий свет" },
  { id: "comic", name: "Комикс", detail: "Контрастная тушь и растр" },
] as const;

export type VideoDraft = Input & {
  line?: string;
  speaker?: string;
  emotion?: string;
  direction?: string;
  characterIds?: string[];
  locationIds?: string[];
  namesOnly?: boolean;
  graphic?: (typeof graphics)[number]["id"];
};
export function styleLine(style: (typeof graphics)[number]) {
  return "\n\nГрафика: " + style.name + ". " + style.detail + ".";
}

// Демо хранит настройки графики в описании дубля.
export function fromTake({ Input: input, File }: Take): VideoDraft {
  if (!File.endsWith(".mp4"))
    return {
      ...input,
      characterIds: [],
      locationIds: [],
      namesOnly: false,
      graphic: undefined,
    };
  const style = graphics.find((item) => input.Prompt.endsWith(styleLine(item)));
  return {
    ...input,
    characterIds: [],
    locationIds: [],
    namesOnly: false,
    graphic: style?.id,
    Prompt: style
      ? input.Prompt.slice(0, -styleLine(style).length)
      : input.Prompt,
  };
}
