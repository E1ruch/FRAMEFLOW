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
export const modes = [
  { kind: "video", label: "Видео" },
  { kind: "voice", label: "Диалоги" },
] as const;
// Исторические дубли и каталог демо по-прежнему могут содержать изображения.
export type Mode = (typeof modes)[number]["kind"] | "image";
