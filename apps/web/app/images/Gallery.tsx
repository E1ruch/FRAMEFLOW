import { useEffect, useRef, useState } from "react";
import { Download, WandSparkles, Pencil, Trash2, X, Undo2 } from "lucide-react";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { file } from "../model/media";
import type { Take } from "../model/types";
import { useEditor } from "../model/workspace";
import css from "./gallery.module.css";

const correction = "contrast(1.12) saturate(1.18) brightness(1.04)";
function editTakeInput(
  take: Take,
  update: ReturnType<typeof useEditor>["updateDraft"],
) {
  update({ ...take.Input, style: undefined });
  requestAnimationFrame(() => document.querySelector("textarea")?.focus());
}

function Actions({
  take,
  close,
  remove,
  preview,
}: {
  take: Take;
  close: () => void;
  remove: () => void;
  preview: boolean;
}) {
  const { updateDraft } = useEditor();
  const [enhanced, setEnhanced] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const image = useRef<HTMLImageElement>(null);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function enhance() {
    if (!url) {
      try {
        const source = image.current!;
        await source.decode();
        const canvas = document.createElement("canvas");
        canvas.width = source.naturalWidth;
        canvas.height = source.naturalHeight;
        const context = canvas.getContext("2d")!;
        if (!("filter" in context)) throw Error();
        context.filter = correction;
        context.drawImage(source, 0, 0);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.96),
        );
        if (!blob) throw Error();
        if (!image.current) return;
        setUrl(URL.createObjectURL(blob));
      } catch {
        setError("Не удалось обработать JPG. Повторите попытку.");
        return;
      }
    }
    setError("");
    setEnhanced(!enhanced);
  }
  useEffect(() => {
    if (preview) void enhance();
  }, [preview]);
  function edit() {
    close();
    editTakeInput(take, updateDraft);
  }
  const download = enhanced ? url : file(take) + "?download";
  const glass = "bg-[#28282def] text-white border-0";
  return (
    <>
      {
        <img
          className={css.full}
          ref={image}
          src={enhanced ? url : file(take)}
          alt={take.Input.Prompt}
        />
      }
      <div className={css.actions}>
        <GlassButton asChild size="md" material="tinted" className={glass}>
          <a
            aria-label="Скачать JPG"
            href={download}
            download="Frameflow.jpg"
            title="Скачать JPG"
          >
            <Download />
            Скачать
          </a>
        </GlassButton>
        <GlassButton
          size="md"
          material="tinted"
          className={glass}
          aria-label={enhanced ? "Вернуть оригинал" : "Улучшить"}
          title="Улучшить цвет и контраст"
          aria-pressed={enhanced}
          onClick={enhance}
        >
          <WandSparkles />
          {enhanced ? "Оригинал" : "Улучшить"}
        </GlassButton>
        <GlassButton
          size="md"
          material="tinted"
          className={glass}
          onClick={edit}
          title="Изменить описание и настройки"
        >
          <Pencil />
          Изменить
        </GlassButton>
        <GlassButton
          size="md"
          material="tinted"
          className={glass}
          onClick={() => setConfirming(true)}
        >
          <Trash2 />
          Удалить
        </GlassButton>
        {enhanced && <small>Цвет и контраст улучшены для скачивания</small>}
        {error && <small role="alert">{error}</small>}
      </div>
      {confirming && (
        <div className={css.confirm}>
          <div>
            <p>Удалить из галереи этого браузера? Дубль останется в студии.</p>
            <GlassButton
              material="tinted"
              className={glass}
              onClick={() => setConfirming(false)}
            >
              Отмена
            </GlassButton>
            <GlassButton
              material="tinted"
              className="bg-[#752835] text-white border-0"
              onClick={remove}
            >
              Удалить из галереи
            </GlassButton>
          </div>
        </div>
      )}
    </>
  );
}

export function Gallery({
  takes,
  submitting,
  storage,
}: {
  takes: Take[];
  submitting: number;
  storage: string;
}) {
  const [hidden, setHidden] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem(storage) || "[]"),
  );
  const { updateDraft } = useEditor();
  const [removing, setRemoving] = useState("");
  const confirmation = useRef<HTMLDialogElement>(null);
  const [autoEnhance, setAutoEnhance] = useState(false);
  const [id, select] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const visible = takes.filter((t) => !hidden.includes(t.ID));
  const grid = useRef<HTMLDivElement>(null);
  const newest = visible[0]?.ID;
  useEffect(() => {
    if (grid.current) grid.current.scrollTop = 0;
  }, [submitting, newest]);
  const cards = [...Array<Take | null>(submitting).fill(null), ...visible];
  const firstReady = visible.find((t) => !t.Due);
  const current = visible.find((t) => t.ID === id);
  function save(ids: string[]) {
    localStorage.setItem(storage, JSON.stringify(ids));
    setHidden(ids);
  }
  function close() {
    setAutoEnhance(false);
    dialog.current?.close();
    select("");
  }
  return (
    <div className={css.gallery} ref={grid}>
      {cards.map((take, i) =>
        !take || take.Due ? (
          <article
            className={css.loading}
            key={take?.ID ?? "sending-" + i}
            aria-busy="true"
            aria-label={"Создаём изображение " + (cards.length - i)}
          >
            <div className={css.orb} aria-hidden="true">
              <WandSparkles />
            </div>
            <span>Создаём…</span>
          </article>
        ) : (
          <article key={take.ID} className={css.card}>
            <button
              className={css.open}
              aria-label={"Открыть изображение " + (cards.length - i)}
              onClick={() => {
                select(take.ID);
                dialog.current?.showModal();
              }}
            >
              <img
                src={file(take)}
                alt={
                  take === firstReady ? "Изображение кадра" : take.Input.Prompt
                }
              />
            </button>
            <div className={css.bar}>
              <span>Создано</span>
              <div className={css.tool} data-tip="Скачать">
                <GlassButton asChild material="tinted" className={css.icon}>
                  <a
                    href={file(take) + "?download"}
                    download
                    aria-label={
                      take === firstReady
                        ? "Скачать JPG"
                        : "Скачать JPG " + (cards.length - i)
                    }
                  >
                    <Download />
                  </a>
                </GlassButton>
              </div>
              <div className={css.tool} data-tip="Улучшить">
                <GlassButton
                  material="tinted"
                  className={css.icon}
                  aria-label="Улучшить"
                  onClick={() => {
                    setAutoEnhance(true);
                    select(take.ID);
                    dialog.current?.showModal();
                  }}
                >
                  <WandSparkles />
                </GlassButton>
              </div>
              <div className={css.tool} data-tip="Изменить">
                <GlassButton
                  material="tinted"
                  className={css.icon}
                  aria-label="Изменить"
                  onClick={() => editTakeInput(take, updateDraft)}
                >
                  <Pencil />
                </GlassButton>
              </div>
              <div className={css.tool} data-tip="Удалить">
                <GlassButton
                  material="tinted"
                  className={css.icon}
                  aria-label="Удалить"
                  onClick={() => {
                    setRemoving(take.ID);
                    confirmation.current?.showModal();
                  }}
                >
                  <Trash2 />
                </GlassButton>
              </div>
            </div>
          </article>
        ),
      )}
      <dialog
        ref={confirmation}
        className={css.question}
        aria-label="Удаление из галереи"
        onClose={() => setRemoving("")}
      >
        <p>Удалить из галереи этого браузера? Дубль останется в студии.</p>
        <GlassButton
          material="tinted"
          className="bg-[#28282def] text-white border-0"
          onClick={() => confirmation.current?.close()}
        >
          Отмена
        </GlassButton>
        <GlassButton
          material="tinted"
          className="bg-[#752835] text-white border-0"
          onClick={() => {
            save([...hidden, removing]);
            confirmation.current?.close();
          }}
        >
          Удалить из галереи
        </GlassButton>
      </dialog>
      {hidden.length > 0 && (
        <button className={css.undo} onClick={() => save(hidden.slice(0, -1))}>
          <Undo2 />
          Вернуть удалённое
        </button>
      )}
      <dialog
        ref={dialog}
        className={css.viewer}
        aria-label="Просмотр изображения"
        onClose={close}
      >
        {current && (
          <>
            <button
              className={css.close}
              onClick={close}
              aria-label="Закрыть просмотр"
            >
              <X />
            </button>
            <Actions
              key={current.ID}
              take={current}
              preview={autoEnhance}
              close={close}
              remove={() => {
                save([...hidden, current.ID]);
                close();
              }}
            />
          </>
        )}
      </dialog>
    </div>
  );
}
