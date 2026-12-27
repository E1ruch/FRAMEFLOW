import { names } from "./catalog";
import type { VideoDraft } from "./graphics";
import type { Material } from "./materials";

export const mentionLabels = {
  character: "Персонаж",
  location: "Локация",
  demo: "Демо",
} as const;

type Source =
  | { type: "character" | "location"; item: Material }
  | { type: "demo"; ref: number };

export type Mention = Source & {
  key: string;
  name: string;
  attached: boolean;
};

export function suggestions(
  draft: VideoDraft,
  characters: Material[],
  locations: Material[],
  legacy: boolean,
  query: string,
  room: number,
) {
  const options: Mention[] = [];
  const needle = query.toLowerCase();
  const matches = (name: string) =>
    name.length <= room && name.toLowerCase().includes(needle);
  const add = (item: Material | undefined, type: "character" | "location") => {
    if (!item || !matches(item.name)) return;
    const ids = type === "character" ? draft.characterIds : draft.locationIds;
    options.push({
      type,
      item,
      name: item.name,
      key: type + "-" + item.id,
      attached: ids?.includes(item.id) ?? false,
    });
  };
  // Обе категории видны в начале списка даже при большом числе героев.
  for (let i = 0; i < Math.max(characters.length, locations.length); i++) {
    add(characters[i], "character");
    add(locations[i], "location");
  }
  if (legacy)
    names.forEach((name, ref) => {
      if (ref && matches(name))
        options.push({
          type: "demo",
          ref,
          name,
          key: "demo-" + ref,
          attached: draft.Refs.includes(ref),
        });
    });
  const rank = (option: Mention) =>
    Number(option.type === "demo") * 4 +
    Number(!option.attached) * 2 +
    Number(!option.name.toLowerCase().startsWith(needle));
  return options.sort((a, b) => rank(a) - rank(b));
}

export function attachment(
  draft: VideoDraft,
  option: Mention,
): Partial<VideoDraft> {
  if (option.attached) return {};
  switch (option.type) {
    case "character":
      return { characterIds: [...(draft.characterIds ?? []), option.item.id] };
    case "location":
      return { locationIds: [...(draft.locationIds ?? []), option.item.id] };
    case "demo":
      return { Refs: [...draft.Refs, option.ref] };
  }
}
