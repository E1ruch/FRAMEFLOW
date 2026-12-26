import {
  ChevronDown,
  Coins,
  Image as Picture,
  Video,
  Mic,
  Paperclip,
  RectangleHorizontal,
  Sparkles,
  X,
  History,
  Box,
} from "lucide-react";
import { names, modes } from "../model/catalog";
import { useWorkspace, useEditor } from "../model/workspace";

export function Composer() {
  const { model, selectMode, draft, toggleReference, updateDraft } =
    useEditor();
  const {
    navigation: { open, pending, shot, setViewedTake },
    commands: { busy, send },
    data: { State: state },
  } = useWorkspace();
  return (
    <div className="composer">
      <div className="row spread">
        <div className="row modes">
          {modes.map(({ kind, label }) => {
            const Icon = { video: Video, image: Picture, voice: Mic }[kind];
            return (
              <button
                key={kind}
                aria-pressed={model.Kind === kind}
                className={model.Kind === kind ? "current" : ""}
                onClick={() => selectMode(kind)}
              >
                <Icon />
                {label}
              </button>
            );
          })}
        </div>
        <button
          title="История дублей"
          aria-label="История дублей"
          onClick={() => open("takes")}
        >
          <History />
        </button>
      </div>
      <div className="inputrow">
        {model.Kind !== "voice" &&
          draft.Refs.map((n) => (
            <button
              className="thumb"
              key={n}
              title={"Убрать: " + names[n]}
              onClick={() => toggleReference(n)}
            >
              <img alt={names[n]} src={"/api/sample/" + n} />
              <X size={12} />
            </button>
          ))}
        <textarea
          value={draft.Prompt}
          maxLength={4000}
          onChange={(x) => updateDraft({ Prompt: x.target.value })}
          aria-label="Описание кадра"
          placeholder={
            model.Kind === "voice"
              ? "Введите реплику персонажа…"
              : "Опишите, что происходит в кадре…"
          }
        />
      </div>
      <div className="actions row">
        <button onClick={() => open("models")}>
          <Box className="lime" />
          {model.Name}
          <ChevronDown />
        </button>
        {model.Kind !== "voice" && (
          <button aria-label="Материалы" onClick={() => open("library")}>
            <Paperclip />
            <span>Материалы</span>
          </button>
        )}
        {model.Kind === "video" && (
          <button onClick={() => open("format")}>
            <RectangleHorizontal />
            {draft.Format === "wide" ? "16:9" : "9:16"} · 5 с
            <ChevronDown />
          </button>
        )}
        <button
          className="primary"
          disabled={
            !draft.Prompt.trim() ||
            pending ||
            busy ||
            state.Available < model.Price
          }
          onClick={() =>
            send(
              {
                Action: "run",
                Parent: shot.ID,
                Input: {
                  ...draft,
                  Refs: model.Kind === "voice" ? [] : draft.Refs,
                },
              },
              setViewedTake,
            )
          }
        >
          <Sparkles />
          {pending
            ? "Генерация…"
            : state.Available < model.Price
              ? "Не хватает токенов"
              : "Создать"}
          <span>
            <Coins />
            {model.Price}
          </span>
        </button>
      </div>
    </div>
  );
}
