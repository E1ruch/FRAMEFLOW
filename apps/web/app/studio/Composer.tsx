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

type MenuKind = "camera" | "format" | "model";
export function Composer() {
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
  } = useWorkspace();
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
  const formatOptions: MenuOption[] = ["wide", "tall"].map((format, i) => ({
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
  const modelOptions: MenuOption[] = models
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
        : modelOptions;
  const prompt = draft.Prompt + promptSuffix;
  const excess = prompt.length - 4000;
  const disabled =
    !legacy ||
    !model ||
    materialsPending ||
    excess > 0 ||
    !draft.Prompt.trim() ||
    pending ||
    busy ||
    state.Available < (model?.Price || 0);
  const run = () => {
    if (disabled || !model || !legacy) return;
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
            {legacy && (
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
                <span>{draft.Format === "wide" ? "16:9" : "9:16"} · 5 с</span>
                <ChevronDown size={14} />
              </Button>
            )}
          </div>
        )}
        <div className={styles.generate}>
          {legacy && model && (
            <Button
              className={styles.model}
              aria-label={model.Name}
              title={"Модель · " + model.Name}
              {...buttonMenuProps("model")}
            >
              {kind === "voice" ? <AudioLines size={17} /> : <Box size={17} />}
              <span>{model.Name}</span> <ChevronDown size={15} />
            </Button>
          )}
          {!legacy && (
            <small className={styles.generationNotice}>
              Генерация не подключена
            </small>
          )}
          <Button
            className={styles.submit}
            disabled={disabled}
            title={
              !legacy
                ? "Подключите генерацию в настройках профиля"
                : state.Available < (model?.Price || 0)
                  ? "Недостаточно тестовых токенов"
                  : !draft.Prompt.trim()
                    ? "Введите описание"
                    : "Создать · Ctrl+Enter / Cmd+Enter"
            }
            onClick={run}
          >
            <span>
              {pending
                ? "Создаём…"
                : state.Available < (model?.Price || 0)
                  ? "Лимит"
                  : "Создать"}
            </span>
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
                : "Модель"
          }
          note={
            menu.kind === "camera"
              ? legacy
                ? "Добавляет подсказку к описанию. В демо видео статично."
                : "Добавляет движение камеры в описание."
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
