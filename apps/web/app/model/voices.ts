export const voices = [
  {
    id: "ru-RU-Chirp3-HD-Leda",
    name: "Алина",
    gender: "Женский",
    age: "Молодой",
    tone: "Звонкий",
  },
  {
    id: "ru-RU-Chirp3-HD-Zephyr",
    name: "Даша",
    gender: "Женский",
    age: "Молодой",
    tone: "Мягкий",
  },
  {
    id: "ru-RU-Chirp3-HD-Aoede",
    name: "Вера",
    gender: "Женский",
    age: "Взрослый",
    tone: "Спокойный",
  },
  {
    id: "ru-RU-Chirp3-HD-Kore",
    name: "Ирина",
    gender: "Женский",
    age: "Взрослый",
    tone: "Уверенный",
  },
  {
    id: "ru-RU-Chirp3-HD-Fenrir",
    name: "Илья",
    gender: "Мужской",
    age: "Молодой",
    tone: "Энергичный",
  },
  {
    id: "ru-RU-Chirp3-HD-Puck",
    name: "Никита",
    gender: "Мужской",
    age: "Молодой",
    tone: "Мягкий",
  },
  {
    id: "ru-RU-Chirp3-HD-Orus",
    name: "Олег",
    gender: "Мужской",
    age: "Взрослый",
    tone: "Сдержанный",
  },
  {
    id: "ru-RU-Chirp3-HD-Charon",
    name: "Борис",
    gender: "Мужской",
    age: "Пожилой",
    tone: "Размеренный",
  },
  {
    id: "Achernar",
    name: "Лиза",
    gender: "Женский",
    age: "Молодой",
    tone: "Нежный",
  },
  {
    id: "Autonoe",
    name: "Лера",
    gender: "Женский",
    age: "Молодой",
    tone: "Яркий",
  },
  {
    id: "Callirrhoe",
    name: "Маша",
    gender: "Женский",
    age: "Взрослый",
    tone: "Непринуждённый",
  },
  {
    id: "Despina",
    name: "Полина",
    gender: "Женский",
    age: "Взрослый",
    tone: "Плавный",
  },
  {
    id: "Erinome",
    name: "Анна",
    gender: "Женский",
    age: "Взрослый",
    tone: "Чистый",
  },
  {
    id: "Gacrux",
    name: "Раиса",
    gender: "Женский",
    age: "Пожилой",
    tone: "Зрелый",
  },
  {
    id: "Laomedeia",
    name: "Настя",
    gender: "Женский",
    age: "Молодой",
    tone: "Бодрый",
  },
  {
    id: "Pulcherrima",
    name: "Яна",
    gender: "Женский",
    age: "Взрослый",
    tone: "Решительный",
  },
  {
    id: "Sulafat",
    name: "Нина",
    gender: "Женский",
    age: "Пожилой",
    tone: "Тёплый",
  },
  {
    id: "Vindemiatrix",
    name: "Мария",
    gender: "Женский",
    age: "Пожилой",
    tone: "Мягкий",
  },
  {
    id: "Achird",
    name: "Артём",
    gender: "Мужской",
    age: "Молодой",
    tone: "Дружелюбный",
  },
  {
    id: "Algenib",
    name: "Григорий",
    gender: "Мужской",
    age: "Пожилой",
    tone: "Хрипловатый",
  },
  {
    id: "Algieba",
    name: "Андрей",
    gender: "Мужской",
    age: "Взрослый",
    tone: "Бархатистый",
  },
  {
    id: "Alnilam",
    name: "Иван",
    gender: "Мужской",
    age: "Взрослый",
    tone: "Твёрдый",
  },
  {
    id: "Enceladus",
    name: "Денис",
    gender: "Мужской",
    age: "Молодой",
    tone: "Придыхание",
  },
  {
    id: "Iapetus",
    name: "Марк",
    gender: "Мужской",
    age: "Взрослый",
    tone: "Чёткий",
  },
  {
    id: "Rasalgethi",
    name: "Лев",
    gender: "Мужской",
    age: "Пожилой",
    tone: "Рассудительный",
  },
  {
    id: "Sadachbia",
    name: "Макс",
    gender: "Мужской",
    age: "Молодой",
    tone: "Живой",
  },
  {
    id: "Sadaltager",
    name: "Павел",
    gender: "Мужской",
    age: "Пожилой",
    tone: "Вдумчивый",
  },
  {
    id: "Schedar",
    name: "Виктор",
    gender: "Мужской",
    age: "Взрослый",
    tone: "Ровный",
  },
  {
    id: "Umbriel",
    name: "Михаил",
    gender: "Мужской",
    age: "Взрослый",
    tone: "Свободный",
  },
  {
    id: "Zubenelgenubi",
    name: "Саша",
    gender: "Мужской",
    age: "Молодой",
    tone: "Разговорный",
  },
] as const;

export type VoiceId = (typeof voices)[number]["id"] | `ru-RU-Wavenet-${string}`;
export function geminiVoice(id: VoiceId) {
  return id.replace("ru-RU-Chirp3-HD-", "");
}
export function samplePath(id: VoiceId) {
  return (
    "/voices/" +
    (id.startsWith("ru-RU-") ? id : "chirp3-hd-" + id.toLowerCase()) +
    ".wav"
  );
}
export function findVoice(id?: VoiceId) {
  return voices.find((voice) => voice.id === id);
}
