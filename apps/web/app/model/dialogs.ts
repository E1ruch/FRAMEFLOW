export const dialogTitles = {
  sections: "Меню",
  plans: "Тарифы",
  imageProject: "Новый сериал для картинки",
  menu: "Меню",
  projects: "Мои сериалы",
  project: "Новый сериал",
  episode: "Новая серия",
  library: "Материалы",
  models: "Выбор модели",
  camera: "Движение камеры",
  format: "Формат видео",
  takes: "История дублей",
  wallet: "Баланс",
  login: "Тестовый профиль",
  help: "Как работает демо",
} as const;
export type DialogName = keyof typeof dialogTitles;
