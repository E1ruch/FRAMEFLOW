import { useRef, useState } from "react";
import {
  Check,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  UsersRound,
  MapPin,
  X,
} from "lucide-react";
import { useEditor } from "../model/workspace";
import { photoLimit, readPhoto, type Material } from "../model/materials";
import { VoicePicker } from "./VoicePicker";
import { findVoice } from "../model/voices";
import { Portrait } from "../shared/Portrait";
import { Button, Input, TextArea } from "../ui";
import styles from "./materials.module.css";
import dialog from "./dialogs.module.css";

function useCollection(location: boolean) {
  const { characters, locations, cast, places, setPlaces, setCast } =
    useEditor();
  const library = location ? locations : characters;
  const selection = location ? places : cast;
  const setSelection = location ? setPlaces : setCast;
  const ids = new Set(selection.map((item) => item.id));
  const toggle = (id: string) => {
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    setSelection([...ids]);
  };
  return { library, ids, setSelection, toggle };
}

export function Materials({ location }: { location: boolean }) {
  const { library, ids, setSelection, toggle } = useCollection(location);
  const { items, editing, status, edit } = library;
  const [query, search] = useState("");
  const term = query.trim().toLowerCase();
  const visible = term
    ? items.filter((item) =>
        (item.name + " " + item.description).toLowerCase().includes(term),
      )
    : items;
  const all = visible.every((item) => ids.has(item.id));
  const Icon = location ? MapPin : UsersRound;
  if (editing) return <MaterialForm location={location} item={editing} />;
  if (status === "loading") return <p role="status">Загружаем материалы…</p>;
  if (status === "error")
    return (
      <>
        <p role="alert">Не удалось открыть хранилище материалов в браузере.</p>
        <Button variant="secondary" onClick={library.reload}>
          Повторить
        </Button>
      </>
    );
  const create = (
    <Button
      variant="secondary"
      className={styles.create}
      onClick={() => {
        search("");
        edit({
          id: crypto.randomUUID(),
          name: "",
          description: "",
          photos: [],
        });
      }}
    >
      <Plus size={17} />
      {location ? "Создать локацию" : "Создать персонажа"}
    </Button>
  );
  return (
    <>
      {!items.length ? (
        <div className={dialog.empty}>
          <Icon size={28} strokeWidth={1.5} />
          <strong role="status">
            {location ? "Локаций пока нет" : "Персонажей пока нет"}
          </strong>
          {create}
        </div>
      ) : (
        <>
          <div className={styles.top}>
            <span aria-live="polite">В кадре · {ids.size}</span>
            {create}
          </div>
          {items.length > 5 && (
            <div className={styles.search}>
              <Input
                type="search"
                aria-label="Поиск по библиотеке"
                placeholder="Поиск"
                value={query}
                onChange={(event) => search(event.target.value)}
              />
              <Button
                disabled={!visible.length}
                onClick={() => {
                  const next = new Set(ids);
                  for (const item of visible) {
                    if (all) next.delete(item.id);
                    else next.add(item.id);
                  }
                  setSelection([...next]);
                }}
              >
                {all && visible.length ? "Снять выбор" : "Выбрать все"}
              </Button>
            </div>
          )}
          <div
            className={styles.list}
            role="group"
            aria-label={location ? "Локации для кадра" : "Персонажи для кадра"}
          >
            {!visible.length && <p role="status">Ничего не найдено</p>}
            {visible.map((item) => {
              const selected = ids.has(item.id);
              const voice = !location && findVoice(item.voiceId);
              return (
                <div key={item.id} className={styles.row}>
                  <Button
                    className={styles.pick}
                    aria-label={item.name}
                    aria-pressed={selected}
                    onClick={() => toggle(item.id)}
                  >
                    <span className={styles.portrait}>
                      <Portrait location={location} photo={item.photos[0]} />
                    </span>
                    <span className={styles.info}>
                      <strong>{item.name}</strong>
                      {voice && <small>Голос · {voice.name}</small>}
                      {item.description && <small>{item.description}</small>}
                    </span>
                    <span className={styles.mark}>
                      {selected ? <Check size={15} /> : <Plus size={15} />}
                    </span>
                  </Button>
                  <Button
                    className={styles.edit}
                    aria-label={
                      (location ? "Изменить локацию " : "Изменить персонажа ") +
                      item.name
                    }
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
        Карточки хранятся в этом браузере. В описание видео добавляется только
        текст.
      </p>
    </>
  );
}

function MaterialForm({
  item,
  location,
}: {
  item: Material;
  location: boolean;
}) {
  const { library, ids, toggle } = useCollection(location);
  const object = location ? "локацию" : "персонажа";
  const { edit, items, processing, setProcessing } = library;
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
      setError(
        location ? "Введите название локации." : "Введите имя персонажа.",
      );
      return;
    }
    setProcessing(true);
    setError("");
    try {
      if (deleting) {
        await library.remove(item.id);
        if (ids.has(item.id)) toggle(item.id);
      } else {
        await library.save({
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
        <strong>
          Удалить {object} «{item.name}»?
        </strong>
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
        <strong>
          {existing
            ? "Изменить " + object
            : location
              ? "Новая локация"
              : "Новый персонаж"}
        </strong>
        {existing && (
          <Button
            disabled={processing}
            className={styles.edit}
            aria-label={"Удалить " + object}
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
          aria-label={location ? "Фотографии локации" : "Фотографии персонажа"}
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
        {location ? "Название" : "Имя"}
        <Input
          aria-label={location ? "Название локации" : "Имя персонажа"}
          required
          autoFocus
          maxLength={80}
          disabled={processing}
          value={item.name}
          placeholder={location ? "Например, крыша в Токио" : "Например, Мира"}
          onChange={(e) => edit({ ...item, name: e.target.value })}
        />
      </label>
      <label>
        Описание
        <TextArea
          aria-label={location ? "Описание локации" : "Описание персонажа"}
          rows={3}
          maxLength={1200}
          disabled={processing}
          value={item.description}
          placeholder={
            location
              ? "Обстановка, освещение, время суток, детали…"
              : "Внешность, одежда, характер, особые приметы…"
          }
          onChange={(e) => edit({ ...item, description: e.target.value })}
        />
      </label>
      {!location && (
        <VoicePicker
          value={item.voiceId}
          disabled={processing}
          onChange={(voiceId) => edit({ ...item, voiceId })}
        />
      )}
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
