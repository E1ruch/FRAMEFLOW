export const panelTitles = {
  editProject: "Изменить сериал",
  editEpisode: "Изменить серию",
  project: "Новый сериал",
  episode: "Новая серия",
  library: "Материалы",
  preview: "Просмотр кадра",
  takes: "История дублей",
  wallet: "Тестовый лимит",
  login: "Тестовый профиль",
  help: "Как работает демо",
} as const;
export type PanelName = keyof typeof panelTitles;
