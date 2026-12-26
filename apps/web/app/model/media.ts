import { type Take, type Shot } from "./types";

export const num = (n: number) => String(n).padStart(2, "0");
export const selectedTake = (s: Shot) =>
  s.Takes.find((t) => t.ID === s.Selected);
export const file = (t: Take) => "/api/file/" + t.ID;
export const cover = (t?: Take) =>
  t && !t.File.endsWith("mp3") ? "/api/sample/" + t.File[0] : "";
