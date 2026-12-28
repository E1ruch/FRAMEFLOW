import { useEffect, useState } from "react";

import type { VoiceId } from "./voices";

export type Material = {
  voiceId?: VoiceId;
  id: string;
  name: string;
  description: string;
  photos: Blob[];
};

type Store = "characters" | "locations";

async function transaction<T>(
  storeName: Store,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(
      storeName === "characters" ? "frameflow-cast" : "frameflow-locations",
      1,
    );
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(storeName, {
        keyPath: ["owner", "id"],
      });
      store.createIndex("owner", "owner");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = operation(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function useMaterials(owner: string, storeName: Store) {
  const [items, setItems] = useState<Material[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [revision, retry] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [editing, edit] = useState<Material | null>(null);
  useEffect(() => {
    let active = true;
    setStatus("loading");
    transaction<Material[]>(storeName, "readonly", (store) =>
      store.index("owner").getAll(owner),
    )
      .then((rows) => {
        if (!active) return;
        setItems(rows);
        setStatus("ready");
      })
      .catch(() => {
        if (active) setStatus("error");
      });
    return () => {
      active = false;
    };
  }, [owner, storeName, revision]);
  async function save(item: Material) {
    await transaction(storeName, "readwrite", (store) =>
      store.put({ ...item, owner }),
    );
    setItems((rows) => [item, ...rows.filter((row) => row.id !== item.id)]);
    edit(null);
  }
  async function remove(id: string) {
    await transaction(storeName, "readwrite", (store) =>
      store.delete([owner, id]),
    );
    setItems((rows) => rows.filter((row) => row.id !== id));
    edit(null);
  }
  return {
    items,
    status,
    processing,
    setProcessing,
    editing,
    edit,
    save,
    remove,
    reload: () => retry((n) => n + 1),
  };
}

export const photoLimit = 4;
export async function readPhoto(file: File): Promise<Blob> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Выберите фотографию в формате JPG, PNG или WebP.");
  if (file.size > 12 * 1024 * 1024)
    throw new Error("Размер каждой фотографии должен быть не больше 12 МБ.");
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("Не удалось открыть фотографию. Выберите другой файл.");
  });
  try {
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Не удалось подготовить фотографию.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new Error("Не удалось подготовить фотографию.")),
        "image/webp",
        0.9,
      ),
    );
  } finally {
    image.close();
  }
}
