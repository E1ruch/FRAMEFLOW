import { type Take, type Shot } from "./types";

export const num = (n: number) => String(n).padStart(2, "0");
export const selectedTake = (s: Shot) =>
  s.Takes.find((t) => t.ID === s.Selected);
export const isSpeech = (t: Take) => t.File.endsWith(".wav");
export const file = (t: Take) =>
  isSpeech(t)
    ? "/api/speech/files/" + encodeURIComponent(t.ID)
    : t.VideoStatus
      ? "/api/video/jobs/" + encodeURIComponent(t.ID) + "/file"
      : "/api/file/" + t.ID;
export const download = (t: Take) =>
  file(t) + (t.VideoStatus ? "?download=1" : "?download");
export function stage(status?: string) {
  switch (status) {
    case "sending":
      return "Отправляем…";
    case "pending":
      return "В очереди";
    case "running":
      return "Генерация";
    case "download_pending":
      return "Сохраняем…";
    case "unknown":
      return "Нужна сверка";
    default:
      return "Создаём…";
  }
}
export const cover = (t?: Take) =>
  t && !t.VideoStatus && !t.File.endsWith("mp3")
    ? "/api/sample/" + t.File[0]
    : "";
