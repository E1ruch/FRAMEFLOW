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
  {
    kind: "video",
    label: "Видео",
    hint: "Опишите сцену и выберите формат ролика",
  },
  {
    kind: "image",
    label: "Изображение",
    hint: "Создайте кадр по описанию и образцам",
  },
  {
    kind: "voice",
    label: "Диалоги",
    hint: "Введите реплику для озвучки персонажа",
  },
] as const;
export type Mode = (typeof modes)[number]["kind"];
