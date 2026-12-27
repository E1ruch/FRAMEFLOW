import { useEffect, useState } from "react";
import type { Material } from "../model/materials";

export function videoScene(
  prompt: string,
  format: string,
  cast: Material[],
  places: Material[],
) {
  const subjects = [
    ...cast.map((item) => ({ item, label: "Персонаж · " + item.name })),
    ...places.map((item) => ({ item, label: "Локация · " + item.name })),
  ];
  const photos = subjects.flatMap(({ item, label }) =>
    item.photos.map((blob) => ({ blob, label })),
  );
  const textOnly = subjects
    .filter(({ item }) => !item.photos.length)
    .map(({ label }) => label);
  const legend = photos
    .map(({ label }, i) => "Image " + (i + 1) + " — " + label)
    .join("\n");
  return {
    prompt,
    ratio: format === "wide" ? "16:9" : "9:16",
    photos,
    textOnly,
    suffix:
      "\n\n" +
      legend +
      "\nСохраняй внешность персонажей и детали локаций по этим фотографиям на протяжении всей сцены.",
  };
}
export type Scene = ReturnType<typeof videoScene> & {
  settings?: {
    models: Partial<Record<"openrouter" | "happywan", string>>;
    resolution: string;
    duration: number;
    audio: boolean;
  };
};

async function encodePhoto(blob: Blob, label: string) {
  const image = await createImageBitmap(blob);
  try {
    const short = Math.min(image.width, image.height);
    const long = Math.max(image.width, image.height);
    if (long > 8 * short)
      throw new Error(label + ". Выберите фото с пропорциями от 1:8 до 8:1.");
    const scale = Math.max(240 / short, Math.min(1, 1600 / long));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.88);
    if (!url.startsWith("data:image/jpeg;base64,")) throw new Error();
    return { type: "reference_image", url };
  } finally {
    image.close();
  }
}

export function useReferences(scene?: Scene) {
  const [media, setMedia] =
    useState<Awaited<ReturnType<typeof encodePhoto>>[]>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!scene) return;
    let cancelled = false;
    async function prepare(photos: Scene["photos"]) {
      if (!photos.length || photos.length > 50)
        throw new Error(
          "Для генерации выберите от 1 до 50 фотографий в студии.",
        );
      let size = 0;
      const result = [];
      for (const { blob, label } of photos) {
        const photo = await encodePhoto(blob, label);
        if (cancelled) return;
        size += photo.url.length;
        if (size > 8 * 1024 * 1024)
          throw new Error(
            "Размер вложений превышает 8 МиБ. Выберите меньше фотографий в студии.",
          );
        result.push(photo);
      }
      setMedia(result);
    }
    prepare(scene.photos).catch((err) => {
      if (!cancelled)
        setError(
          (err.constructor === Error && err.message) ||
            "Не удалось подготовить фото. Проверьте вложения в студии.",
        );
    });
    return () => {
      cancelled = true;
    };
  }, [scene, attempt]);
  return {
    media,
    error,
    retry: () => {
      setError("");
      retry((n) => n + 1);
    },
  };
}
