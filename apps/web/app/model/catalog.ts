export const names = [
  "",
  "Аки",
  "Переулок",
  "Кен",
  "Автомобиль",
  "Токио",
  "Чип",
  "Взгляд",
  "Крыша",
];
export const tabs = ["Персонажи", "Локации", "Образы"];
export const groups = [
  [1, 3],
  [2, 5, 8],
  [7, 4, 6],
];
export const modes = [
  { kind: "video", label: "Видео" },
  { kind: "voice", label: "Диалоги" },
] as const;
// Исторические дубли и каталог демо по-прежнему могут содержать изображения.
export type Mode = (typeof modes)[number]["kind"] | "image";
