export const dialogTitles = {
  sections: "Меню",
  imageProject: "Новый сериал для картинки",
  menu: "Меню",
  projects: "Мои сериалы",
  project: "Новый сериал",
  episode: "Новая серия",
  library: "Материалы",
  models: "Выбор модели",
  camera: "Движение камеры",
  format: "Формат видео",
  preview: "Просмотр кадра",
  takes: "История дублей",
  wallet: "Тестовый лимит",
  login: "Тестовый профиль",
  help: "Как работает демо",
} as const;
export type DialogName = keyof typeof dialogTitles;
