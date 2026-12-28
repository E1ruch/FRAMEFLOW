import { videoScene, type Scene } from "../happywan/scene";
import { ModelIcon, shortName } from "../video/ModelIcon";
import { useGeneration, dollars } from "../video/useGeneration";
import { useEffect, useId, useState } from "react";
import { References } from "./References";
import { Prompt } from "./Prompt";
import styles from "./composer.module.css";
import { Button, Card } from "../ui";
import {
  ChevronDown,
  Camera,
  RectangleHorizontal,
  Images,
  ArrowUp,
  Box,
  AudioLines,
  RectangleVertical,
  Coins,
} from "lucide-react";
import { useWorkspace, useEditor } from "../model/workspace";
import { PopoverMenu, type MenuOption } from "./PopoverMenu";
import { moves } from "../dialogs/Camera";

type MenuKind = "camera" | "format" | "model" | "resolution" | "duration";
export function Composer({ onVideo }: { onVideo: (scene: Scene) => void }) {
  const {
    model,
    kind,
    draft,
    updateDraft,
    graphic,
    promptSuffix,
    cast,
    places,
    materialsPending,
    materialsError,
  } = useEditor();
  const {
    navigation: { open, pending, shot, setViewedTake, panel },
    commands: { busy, send },
    data: { State: state, Models: models },
    legacy,
    setSendingShot,
    session,
    videoConnection,
  } = useWorkspace();

  const [videoModelID, setVideoModelID] = useState("");
  const [videoResolution, setVideoResolution] = useState("");
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoRatio, setVideoRatio] = useState("");

  const photoCount =
    kind === "video"
      ? [...cast, ...places].reduce((n, item) => n + item.photos.length, 0)
      : 0;
  const realModels = videoConnection.models.filter(
    (m) => !photoCount || (m.reference_limit || 0) >= photoCount,
  );
  const realModel =
    realModels.find((m) => m.id === videoModelID) || realModels[0];
  const real = !legacy && kind === "video" ? realModel : undefined;
  const ratio = real?.ratios.includes(videoRatio)
    ? videoRatio
    : real?.ratios.includes(draft.Format === "wide" ? "16:9" : "9:16")
      ? draft.Format === "wide"
        ? "16:9"
        : "9:16"
      : real?.ratios[0];
  const resolution = real?.resolutions.includes(videoResolution)
    ? videoResolution
    : real?.resolutions[0];
  const duration = real?.durations.includes(videoDuration)
    ? videoDuration
    : real?.durations[0];
  const [menu, setMenu] = useState<{
    kind: MenuKind;
    anchor: HTMLButtonElement;
  }>();
  const menuId = useId();
  const closeMenu = (restoreFocus: boolean) => {
    const anchor = menu?.anchor;
    setMenu(undefined);
    if (restoreFocus)
      requestAnimationFrame(() => anchor?.focus({ preventScroll: true }));
  };
  useEffect(() => {
    setMenu(undefined);
  }, [shot.ID, kind, panel]);
  const toggleMenu = (kind: MenuKind, anchor: HTMLButtonElement) => {
    setMenu((current) =>
      current?.kind === kind ? undefined : { kind, anchor },
    );
  };
  const buttonMenuProps = (kind: MenuKind) => ({
    "aria-haspopup": "menu" as const,
    "aria-expanded": menu?.kind === kind,
    "aria-controls": menu?.kind === kind ? menuId : undefined,
    onClick: (e: React.MouseEvent<HTMLButtonElement>) =>
      toggleMenu(kind, e.currentTarget),
    onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        setMenu({ kind, anchor: e.currentTarget });
      } else if (e.key === "Escape" && menu?.kind === kind) {
        e.preventDefault();
        closeMenu(true);
      }
    },
  });
  const cameraOptions: MenuOption[] = moves.map(
    ({ label, text, icon: Icon }) => {
      const next = draft.Prompt + (draft.Prompt ? "\n" : "") + text;
      return {
        id: label,
        label,
        icon: <Icon size={16} />,
        disabled: next.length > 4000,
        choose: () => updateDraft({ Prompt: next }),
      };
    },
  );
  const formatOptions: MenuOption[] = real
    ? real.ratios.map((r) => ({
        id: r,
        label: r,
        checked: ratio === r,
        choose: () => {
          setVideoRatio(r);
          if (r === "16:9" || r === "9:16")
            updateDraft({ Format: r === "16:9" ? "wide" : "tall" });
        },
      }))
    : ["wide", "tall"].map((format, i) => ({
        id: format,
        label: i ? "9:16 · Вертикальное" : "16:9 · Горизонтальное",
        icon: (
          <RectangleHorizontal
            size={16}
            style={i ? { transform: "rotate(90deg)" } : undefined}
          />
        ),
        checked: draft.Format === format,
        choose: () => updateDraft({ Format: format }),
      }));
  const modelOptions: MenuOption[] = real
    ? realModels.map((m) => ({
        id: m.id,
        label: shortName(m),
        icon: <ModelIcon id={m.id} />,
        checked: m.id === real.id,
        choose: () => setVideoModelID(m.id),
      }))
    : models
        .filter((x) => x.Kind === kind)
        .map((x) => ({
          id: x.ID,
          label: x.Name,
          icon: kind === "voice" ? <AudioLines size={16} /> : <Box size={16} />,
          detail: (
            <>
              <Coins size={14} aria-hidden="true" />
              {x.Price}
            </>
          ),
          accessibleLabel: x.Name + ", тестовых токенов: " + x.Price,
          checked: model?.ID === x.ID,
          choose: () => updateDraft({ Model: x.ID }),
        }));
  const choices =
    menu?.kind === "camera"
      ? cameraOptions
      : menu?.kind === "format"
        ? formatOptions
        : menu?.kind === "duration" && real
          ? real.durations.map((d) => ({
              id: String(d),
              label: d + " с",
              checked: duration === d,
              choose: () => setVideoDuration(d),
            }))
          : menu?.kind === "resolution" && real
            ? real.resolutions.map((r) => ({
                id: r,
                label: r.toUpperCase(),
                checked: resolution === r,
                choose: () => setVideoResolution(r),
              }))
            : modelOptions;
  const prompt = draft.Prompt + promptSuffix;
  const scene =
    real && photoCount
      ? videoScene(prompt, draft.Format, cast, places)
      : undefined;
  const fullPrompt = prompt + (scene?.suffix || "");
  const excess = Array.from(fullPrompt).length - 4000;
  const generation = useGeneration(
    session.user?.id || "",
    real && duration && resolution && ratio && !materialsPending
      ? {
          model: real.id,
          ratio,
          duration,
          resolution,
          audio: !!real.audio,
          reference_count: photoCount,
        }
      : undefined,
  );
  const disabled =
    (!legacy ? !real || generation.blocked : !model) ||
    materialsPending ||
    excess > 0 ||
    !draft.Prompt.trim() ||
    pending ||
    busy ||
    (legacy && state.Available < (model?.Price || 0));
  const run = () => {
    if (disabled) return;
    if (!legacy) {
      closeMenu(false);
      setSendingShot(shot.ID);
      setViewedTake("");
      void generation
        .submit(shot.ID, fullPrompt, scene)
        .finally(() => setSendingShot(""));
      return;
    }
    if (!model) return;
    closeMenu(false);
    void send(
      {
        Action: "run",
        Parent: shot.ID,
        Input: {
          Model: draft.Model,
          Format: draft.Format,
          Prompt: prompt,
          Refs: kind === "voice" ? [] : draft.Refs,
        },
      },
      setViewedTake,
    );
  };
  return (
    <Card
      role="region"
      aria-label="Создание кадра"
      className={styles.composer}
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.repeat ||
          !(event.ctrlKey || event.metaKey) ||
          event.key !== "Enter" ||
          !(event.target instanceof HTMLTextAreaElement)
        )
          return;
        event.preventDefault();
        run();
      }}
    >
      {kind !== "voice" &&
        (graphic ||
          places.length > 0 ||
          cast.length > 0 ||
          draft.Refs.length > 0) && <References />}
      <Prompt key={shot.ID + kind} />
      {materialsPending && (
        <p role="status">
          {materialsError
            ? "Не удалось загрузить материалы. Откройте «Материалы» и повторите загрузку."
            : "Загружаем материалы…"}
        </p>
      )}
      {kind === "video" &&
      (cast.length || places.length) &&
      (draft.namesOnly || excess > 0) ? (
        <label className={styles.namesOnly}>
          <input
            type="checkbox"
            checked={!!draft.namesOnly}
            onChange={(event) =>
              updateDraft({ namesOnly: event.target.checked })
            }
          />
          Только имена и названия без описаний
        </label>
      ) : null}
      {real && photoCount > 0 && (
        <div className={styles.feedback}>
          В OpenRouter вместе с описанием отправятся фото · {photoCount}
        </div>
      )}
      {real && generation.quoteFailed && (
        <div role="alert" className={styles.feedback}>
          Цена недоступна <Button onClick={generation.retry}>Повторить</Button>
        </div>
      )}
      {!legacy && generation.notice && (
        <div role="status" className={styles.feedback}>
          {generation.notice} <a href="/video">Видео и история</a>
        </div>
      )}
      {excess > 0 && (
        <p role="alert">
          Сократите описание на {excess} симв. или уберите часть материалов.
        </p>
      )}
      <div className={styles.actions}>
        {kind === "video" && (
          <div className={styles.settings}>
            <Button
              className={styles.control}
              aria-label="Библиотека материалов"
              aria-haspopup="dialog"
              onClick={() => open("library")}
            >
              <Images size={17} /> <span>Материалы</span>
            </Button>
            <Button
              className={styles.control}
              aria-label="Камера"
              title="Камера"
              {...buttonMenuProps("camera")}
            >
              <Camera size={17} /> <span>Камера</span>
            </Button>
            {(legacy || real) && (
              <Button
                className={styles.control}
                title="Формат видео"
                {...buttonMenuProps("format")}
              >
                {draft.Format === "wide" ? (
                  <RectangleHorizontal size={17} />
                ) : (
                  <RectangleVertical size={17} />
                )}
                <span>
                  {real
                    ? ratio
                    : draft.Format === "wide"
                      ? "16:9 · 5 с"
                      : "9:16 · 5 с"}
                </span>
                <ChevronDown size={14} />
              </Button>
            )}
            {real && (
              <>
                <Button
                  className={styles.control}
                  aria-label="Разрешение видео"
                  {...buttonMenuProps("resolution")}
                >
                  <span>{resolution?.toUpperCase()}</span>
                  <ChevronDown size={14} />
                </Button>
                <Button
                  className={styles.control}
                  aria-label="Длительность видео"
                  {...buttonMenuProps("duration")}
                >
                  <span>{duration} с</span>
                  <ChevronDown size={14} />
                </Button>
              </>
            )}
          </div>
        )}
        <div className={styles.generate}>
          {((legacy && model) || real) && (
            <Button
              className={styles.model}
              aria-label={real ? shortName(real) : model?.Name}
              title={"Модель · " + (real?.name || model?.Name)}
              {...buttonMenuProps("model")}
            >
              {real ? (
                <ModelIcon id={real.id} />
              ) : kind === "voice" ? (
                <AudioLines size={17} />
              ) : (
                <Box size={17} />
              )}
              <span>{real ? shortName(real) : model?.Name}</span>{" "}
              <ChevronDown size={15} />
            </Button>
          )}
          {legacy && photoCount > 0 && (
            <Button
              className={styles.submit}
              disabled={materialsPending || busy || pending}
              onClick={() =>
                onVideo(videoScene(prompt, draft.Format, cast, places))
              }
            >
              Видео с фото · {photoCount}
            </Button>
          )}
          {!legacy && !real && (
            <small className={styles.generationNotice}>
              {kind === "voice"
                ? "Голос не подключён"
                : videoConnection.catalog.isFetching &&
                    videoConnection.connection.data?.configured
                  ? "Загружаем модели…"
                  : videoConnection.connection.data?.configured
                    ? photoCount
                      ? "Нет модели для всех фото"
                      : "Нет доступных моделей"
                    : "Генерация не подключена"}
            </small>
          )}
          <Button
            className={styles.submit}
            disabled={disabled}
            title={
              !legacy
                ? real
                  ? "Запустить генерацию в OpenRouter по указанной оценке · Ctrl+Enter / Cmd+Enter"
                  : "Подключите генерацию в настройках профиля"
                : state.Available < (model?.Price || 0)
                  ? "Недостаточно тестовых токенов"
                  : !draft.Prompt.trim()
                    ? "Введите описание"
                    : "Создать · Ctrl+Enter / Cmd+Enter"
            }
            onClick={run}
          >
            <span>
              {real
                ? generation.sending
                  ? "Отправляем…"
                  : "Создать"
                : pending
                  ? "Создаём…"
                  : state.Available < (model?.Price || 0)
                    ? "Лимит"
                    : legacy && photoCount
                      ? "Демо"
                      : "Создать"}
            </span>
            {real && (
              <small aria-live="polite">
                {generation.price
                  ? dollars(generation.price / 1e6)
                  : generation.quoteFailed
                    ? "—"
                    : "…"}
              </small>
            )}
            {legacy && model && (
              <small title="Стоимость в тестовых токенах">
                <Coins size={14} />
                {model.Price}
              </small>
            )}
            <ArrowUp size={17} />
          </Button>
        </div>
      </div>
      {menu && (
        <PopoverMenu
          key={menu.kind}
          anchor={menu.anchor}
          id={menuId}
          label={
            menu.kind === "camera"
              ? "Движение камеры"
              : menu.kind === "format"
                ? "Формат видео"
                : menu.kind === "resolution"
                  ? "Разрешение"
                  : menu.kind === "duration"
                    ? "Длительность"
                    : "Модель"
          }
          note={
            menu.kind === "camera"
              ? legacy
                ? "Добавляет подсказку к описанию. В демо видео статично."
                : "Добавляет движение камеры в описание."
              : real
                ? undefined
                : menu.kind === "format"
                  ? "Тестовое видео · 5 секунд"
                  : "Тестовая цена за дубль"
          }
          options={choices}
          onClose={closeMenu}
        />
      )}
    </Card>
  );
}
