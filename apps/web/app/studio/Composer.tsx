import { References } from "./References";
import { Prompt } from "./Prompt";
import layout from "../ui/layout.module.css";
import styles from "./composer.module.css";
import { Button, Card, SegmentedControl, cx } from "../ui";
import {
  ChevronDown,
  Coins,
  Image as Picture,
  Video,
  Mic,
  Camera,
  RectangleHorizontal,
  Sparkles,
  History,
  Box,
} from "lucide-react";
import { modes } from "../model/catalog";
import { useWorkspace, useEditor } from "../model/workspace";

export function Composer({ onRun }: { onRun: () => void }) {
  const { model, selectMode, draft } = useEditor();
  const {
    navigation: { open, pending, shot, setViewedTake },
    commands: { busy, send },
    data: { State: state },
  } = useWorkspace();
  const disabled = !draft.Prompt.trim() || pending || busy || state.Available < model.Price;
  const run = () => {
    if (disabled) return;
    onRun();
    void send({ Action: "run", Parent: shot.ID, Input: { ...draft, Refs: model.Kind === "voice" ? [] : draft.Refs } }, setViewedTake);
  };
  return (
    <Card
      variant="panel"
      role="region"
      aria-label="Создание кадра"
      className={styles.composer}
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.nativeEvent.isComposing || event.repeat ||
          !(event.ctrlKey || event.metaKey) || event.key !== "Enter" ||
          !(event.target instanceof HTMLTextAreaElement)) return;
        event.preventDefault();
        run();
      }}
    >
      <div className={cx(layout.row, layout.spread, styles.toolbar)}>
        <SegmentedControl
          label="Тип результата"
          options={modes.map(({ label, kind }) => {
            const Icon = { video: Video, image: Picture, voice: Mic }[kind];
            return { value: kind, label, icon: <Icon /> };
          })}
          value={model.Kind}
          onChange={selectMode}
        />
        <Button
          title="История дублей"
          aria-label="История дублей"
          onClick={() => open("takes")}
        >
          <History />
        </Button>
      </div>
      {model.Kind !== "voice" && <References />}
      <Prompt key={shot.ID + model.Kind} />
      <div className={cx(styles.actions, layout.row)}>
        {model.Kind === "video" && (
          <Button variant="secondary" onClick={() => open("camera")}>
            <Camera />
            Камера
          </Button>
        )}
        {model.Kind === "video" && (
          <Button variant="secondary" onClick={() => open("format")}>
            <RectangleHorizontal
              className={draft.Format === "tall" ? styles.vertical : undefined}
            />
            {draft.Format === "wide" ? "16:9" : "9:16"} · 5 с
            <ChevronDown />
          </Button>
        )}
        <Button
          variant="secondary"
          aria-label={model.Name}
          className={styles.model}
          onClick={() => open("models")}
        >
          <Box />
          <span>
            <small>Модель</small>
            {model.Name}
          </span>
          <ChevronDown />
        </Button>
        <Button
          variant="primary"
          className={styles.submit}
          disabled={disabled}
          title="Ctrl+Enter / Cmd+Enter"
          onClick={run}
        >
          <Sparkles />
          {pending
            ? "Генерация…"
            : state.Available < model.Price
              ? "Не хватает токенов"
              : "Создать"}
          <span>
            <Coins aria-hidden="true" />
            {model.Price}
          </span>
        </Button>
      </div>
    </Card>
  );
}
