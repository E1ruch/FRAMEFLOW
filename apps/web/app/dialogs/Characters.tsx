import { useRef, useState } from "react";
import {
  Check,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import { useEditor } from "../model/workspace";
import { photoLimit, readPhoto, type Character } from "../model/characters";
import { Portrait } from "../shared/Portrait";
import { Button, Input, TextArea } from "../ui";
import styles from "./characters.module.css";
import dialog from "./dialogs.module.css";

export function Characters() {
  const { characters, cast, toggleCharacter } = useEditor();
  const { items, editing, status, edit } = characters;
  if (editing) return <CharacterForm item={editing} />;
  if (status === "loading") return <p role="status">Загружаем персонажей…</p>;
  if (status === "error")
    return (
      <>
        <p role="alert">Не удалось открыть хранилище персонажей в браузере.</p>
        <Button variant="secondary" onClick={characters.reload}>
          Повторить
        </Button>
      </>
    );
  const create = (
    <Button
      variant="secondary"
      className={styles.create}
      onClick={() =>
        edit({ id: crypto.randomUUID(), name: "", description: "", photos: [] })
      }
    >
      <Plus size={17} />
      Создать персонажа
    </Button>
  );
  return (
    <>
      {!items.length ? (
        <div className={dialog.empty}>
          <UsersRound size={28} strokeWidth={1.5} />
          <strong role="status">Персонажей пока нет</strong>
          {create}
        </div>
      ) : (
        <>
          <div className={styles.top}>
            <span aria-live="polite">В кадре · {cast.length}</span>
            {create}
          </div>
          <div
            className={styles.list}
            role="group"
            aria-label="Персонажи для кадра"
          >
            {items.map((item) => {
              const selected = cast.some((x) => x.id === item.id);
              return (
                <div key={item.id} className={styles.row}>
                  <Button
                    className={styles.pick}
                    aria-label={item.name}
                    aria-pressed={selected}
                    onClick={() => toggleCharacter(item.id)}
                  >
                    <span className={styles.portrait}>
                      <Portrait photo={item.photos[0]} />
                    </span>
                    <span className={styles.info}>
                      <strong>{item.name}</strong>
                      {item.description && <small>{item.description}</small>}
                    </span>
                    <span className={styles.mark}>
                      {selected ? <Check size={15} /> : <Plus size={15} />}
                    </span>
                  </Button>
                  <Button
                    className={styles.edit}
                    aria-label={"Изменить персонажа " + item.name}
                    title="Изменить"
                    onClick={() => edit(item)}
                  >
                    <Pencil size={16} />
                  </Button>
                </div>
              );
            })}
          </div>
        </>
      )}
      <p className={dialog.hint}>
        Персонажи хранятся в этом браузере. В описание видео попадут только
        имена и описания выбранных героев.
      </p>
    </>
  );
}

function CharacterForm({ item }: { item: Character }) {
  const { characters, cast, toggleCharacter } = useEditor();
  const { edit, items, processing, setProcessing } = characters;
  const existing = items.some((x) => x.id === item.id);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function addPhotos(files: File[]) {
    if (!files.length || processing) return;
    if (files.length + item.photos.length > photoLimit) {
      setError("Можно добавить до четырёх фотографий. Выберите меньше файлов.");
      return;
    }
    setError("");
    setProcessing(true);
    try {
      const photos = [...item.photos];
      for (const file of files) photos.push(await readPhoto(file));
      edit({ ...item, photos });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Не удалось загрузить фото. Попробуйте ещё раз.",
      );
    } finally {
      setProcessing(false);
    }
  }
  async function submit(deleting = false) {
    if (processing) return;
    const name = item.name.trim();
    if (!deleting && !name) {
      setError("Введите имя персонажа.");
      return;
    }
    setProcessing(true);
    setError("");
    try {
      if (deleting) {
        await characters.remove(item.id);
        if (cast.some((x) => x.id === item.id)) toggleCharacter(item.id);
      } else {
        await characters.save({
          ...item,
          name,
          description: item.description.trim(),
        });
      }
    } catch {
      setError(
        "Не удалось записать изменения. Проверьте свободное место в браузере и повторите.",
      );
    } finally {
      setProcessing(false);
    }
  }
  if (confirm)
    return (
      <>
        <strong>Удалить персонажа «{item.name}»?</strong>
        <p>
          Карточка и фотографии исчезнут из библиотеки и всех кадров. Текст в
          истории дублей сохранится.
        </p>
        {error && <p role="alert">{error}</p>}
        <div className={dialog.footer}>
          <Button
            variant="secondary"
            autoFocus
            disabled={processing}
            onClick={() => setConfirm(false)}
          >
            Отмена
          </Button>
          <Button
            variant="primary"
            disabled={processing}
            onClick={() => submit(true)}
          >
            Удалить
          </Button>
        </div>
      </>
    );
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className={styles.top}>
        <strong>{existing ? "Изменить персонажа" : "Новый персонаж"}</strong>
        {existing && (
          <Button
            disabled={processing}
            className={styles.edit}
            aria-label="Удалить персонажа"
            onClick={() => setConfirm(true)}
          >
            <Trash2 size={17} />
          </Button>
        )}
      </div>
      <div className={styles.gallery}>
        <span>
          Фотографии{" "}
          <small>
            {item.photos.length} / {photoLimit}
          </small>
        </span>
        <input
          hidden
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          aria-label="Фотографии персонажа"
          disabled={processing}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            void addPhotos(files);
          }}
        />
        <div className={styles.photos}>
          {item.photos.map((photo, index) => (
            <div key={index} className={styles.photo}>
              <Portrait photo={photo} alt={"Фото " + (index + 1)} />
              <Button
                disabled={processing}
                aria-label={"Убрать фото " + (index + 1)}
                onClick={() =>
                  edit({
                    ...item,
                    photos: item.photos.filter((_, i) => i !== index),
                  })
                }
              >
                <X size={14} />
              </Button>
            </div>
          ))}
          {item.photos.length < photoLimit && (
            <Button
              disabled={processing}
              className={styles.upload}
              aria-label="Добавить фото"
              onClick={() => input.current?.click()}
            >
              <ImagePlus size={22} strokeWidth={1.6} />
              {item.photos.length === 0 && "Добавить фото"}
            </Button>
          )}
        </div>
        <small>JPG, PNG или WebP до 12 МБ. Первое фото станет обложкой.</small>
      </div>
      <label>
        Имя
        <Input
          aria-label="Имя персонажа"
          required
          autoFocus
          maxLength={80}
          disabled={processing}
          value={item.name}
          placeholder="Например, Мира"
          onChange={(e) => edit({ ...item, name: e.target.value })}
        />
      </label>
      <label>
        Описание
        <TextArea
          aria-label="Описание персонажа"
          rows={3}
          maxLength={1200}
          disabled={processing}
          value={item.description}
          placeholder="Внешность, одежда, характер, особые приметы…"
          onChange={(e) => edit({ ...item, description: e.target.value })}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className={dialog.footer}>
        <Button
          variant="secondary"
          disabled={processing}
          onClick={() => edit(null)}
        >
          Отмена
        </Button>
        <Button type="submit" variant="primary" disabled={processing}>
          {processing ? "Подождите…" : "Сохранить"}
        </Button>
      </div>
    </form>
  );
}
