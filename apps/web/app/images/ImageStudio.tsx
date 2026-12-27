import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import { useState, useRef } from "react";
import { Menu, ImagePlus, Sparkle, PanelsTopLeft } from "lucide-react";
import { ProjectRail } from "../home/ProjectRail";
import home from "../home/home.module.css";
import { GlassSelect } from "@/components/liquid-glass/glass-select";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { Account, ErrorNotice } from "../shared/Chrome";
import { Button, Spinner } from "../ui";
import { useWorkspace, useEditor } from "../model/workspace";
import { Gallery } from "./Gallery";
import styles from "./images.module.css";

const presets = ["Кино", "Аниме", "Акварель", "Реализм"];

const quantities = [1, 2, 3, 4].map((n) => ({
  value: String(n),
  label: "×" + n,
}));
const ratios = ["1:1", "3:4", "4:3", "16:9", "9:16"];
function FormatPicker() {
  const { draft, updateDraft } = useEditor();
  const [expanded, setExpanded] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const value = ratios.includes(draft.Format)
    ? draft.Format
    : draft.Format === "tall"
      ? "9:16"
      : "16:9";
  return (
    <div
      className={styles.format}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setExpanded(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setExpanded(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        aria-label={"Формат " + value}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <i style={{ aspectRatio: value.replace(":", "/") }} />
        {value} · ×{draft.count ?? 1}
      </button>
      {expanded && (
        <div className={styles.options}>
          <strong>Формат</strong>
          <GlassTabs
            aria-label="Формат картинки"
            size="sm"
            className="w-full [&_button]:flex-1 [&_button]:px-0! bg-black/40"
            highlightClassName="bg-[#384827] border border-(--accent)"
            value={value}
            onValueChange={(Format) => updateDraft({ Format })}
            options={ratios.map((label) => ({ value: label, label }))}
          />
          <strong>Сколько картинок</strong>
          <GlassTabs
            aria-label="Количество картинок"
            size="sm"
            className="w-full [&_button]:flex-1 [&_button]:px-0! bg-black/40"
            highlightClassName="bg-[#384827] border border-(--accent)"
            value={String(draft.count ?? 1)}
            onValueChange={(value) => updateDraft({ count: Number(value) })}
            options={quantities}
          />
        </div>
      )}
    </div>
  );
}
export function ImageStudio() {
  const {
    navigation: {
      project,
      episode,
      shot,
      shotNumber,
      open,
      navigate,
      pending,
      latest,
      modal,
    },
    storageKey,
    data: { Models, State },
    commands: { busy, sending, send, error },
  } = useWorkspace();
  const { model, draft, updateDraft } = useEditor();
  const models = Models.filter((m) => m.Kind === "image");
  const isImage = (id: string) => models.some((m) => m.ID === id);
  const results =
    shot?.Takes.filter((t) => isImage(t.Input.Model) && !t.Failed).reverse() ??
    [];
  const submitting =
    sending?.Action === "run" &&
    sending.Parent === shot?.ID &&
    isImage(sending.Input.Model) &&
    !pending
      ? (sending.Count ?? 1)
      : 0;
  const failed = latest?.Failed && isImage(latest.Input.Model);
  const { style, count = 1, ...input } = draft;
  const prompt = style ? draft.Prompt + " · " + style : draft.Prompt;
  const price = model.Price * count;
  const insufficient = State.Available < price;
  const disabled =
    pending ||
    busy ||
    (project && (!draft.Prompt.trim() || insufficient || prompt.length > 4000));
  function run() {
    if (disabled) return;
    if (!project) return open("imageProject");
    void send({
      Action: "run",
      Count: count,
      Parent: shot.ID,
      Input: {
        ...input,
        Prompt: prompt,
        Format:
          draft.Format === "wide"
            ? "16:9"
            : draft.Format === "tall"
              ? "9:16"
              : draft.Format,
      },
    });
  }
  return (
    <div className={styles.layout}>
      <aside className={home.sidebar}>
        <ProjectRail />
      </aside>
      <main className={styles.page} aria-label="Генерация изображений">
        <header className={styles.header}>
          <Button
            onClick={() => open("sections")}
            aria-label="Меню"
            className={styles.back}
          >
            <Menu />
          </Button>
          <div className={styles.title}>
            <h1>Картинка</h1>
            {project && (
              <small>
                {project.Name} · Кадр {shotNumber}
              </small>
            )}
          </div>
          <Account />
        </header>
        <section
          className={styles.canvas}
          aria-label="Результат"
          aria-live="polite"
        >
          {pending && !isImage(latest!.Input.Model) && (
            <div className={styles.wait}>
              <Spinner /> Ждём завершения генерации кадра…
            </div>
          )}
          {results.length || submitting ? (
            <Gallery
              key={shot.ID}
              takes={results}
              submitting={submitting}
              storage={storageKey + ":gallery:" + shot.ID}
            />
          ) : (
            !pending && (
              <div className={styles.logo} role="img" aria-label={model.Name}>
                {model.Name.split(" ").map((word) => (
                  <span key={word} data-word={word}>
                    {word}
                  </span>
                ))}
              </div>
            )
          )}
        </section>
        <div className={styles.bounds}>
          <div className={styles.dock}>
            {!modal && <ErrorNotice />}
            {failed && (
              <p role="alert">
                Не удалось создать изображение. Попробуйте ещё раз.
              </p>
            )}
            <textarea
              className={styles.prompt}
              rows={3}
              aria-keyshortcuts="Control+Enter Meta+Enter"
              title="Создать по Ctrl+Enter или ⌘+Enter"
              aria-label="Описание картинки"
              placeholder="Опишите картинку…"
              maxLength={4000}
              value={draft.Prompt}
              onChange={(e) => updateDraft({ Prompt: e.currentTarget.value })}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  (e.ctrlKey || e.metaKey) &&
                  !e.nativeEvent.isComposing &&
                  !e.repeat
                ) {
                  e.preventDefault();
                  run();
                }
              }}
            />
            <div className={styles.tools}>
              <GlassButton
                size="md"
                material="tinted"
                className="bg-[#29292f] text-white border-0 px-4!"
                icon={<ImagePlus />}
                iconPosition="start"
                aria-label="Библиотека материалов"
                onClick={() => open("library")}
              >
                Фото{draft.Refs.length ? " · " + draft.Refs.length : ""}
              </GlassButton>
              <div className={styles.choice}>
                <GlassSelect
                  className="w-full! [&>:first-child]:sr-only"
                  label="Стиль"
                  placeholder="Стиль"
                  options={[
                    { value: "none", label: "Без стиля" },
                    ...presets.map((label) => ({ value: label, label })),
                  ]}
                  value={style || null}
                  onValueChange={(name) =>
                    updateDraft({
                      style: name && name !== "none" ? name : undefined,
                    })
                  }
                />
              </div>
              <FormatPicker />
              <div className={styles.choice}>
                <GlassSelect
                  className="w-full! [&>:first-child]:sr-only"
                  label="Модель"
                  value={model.ID}
                  options={models.map((m) => ({ value: m.ID, label: m.Name }))}
                  onValueChange={(Model) => {
                    if (Model) updateDraft({ Model });
                  }}
                />
              </div>
              <GlassButton
                size="md"
                material="tinted"
                className="bg-(--accent) text-[#151b10] border-0 disabled:opacity-70! px-4!"
                disabled={!!disabled}
                onClick={run}
              >
                {pending || busy
                  ? "Ожидание…"
                  : !project
                    ? "Создать сериал"
                    : insufficient
                      ? "Мало токенов"
                      : error || failed
                        ? "Повторить"
                        : "Создать"}
                {project && (
                  <span className={styles.price}>
                    {price}
                    <Sparkle fill="currentColor" aria-hidden="true" />
                    <span className="sr-only"> токенов</span>
                  </span>
                )}
              </GlassButton>
            </div>
            {prompt.length > 4000 && (
              <p role="alert">Сократите описание до 4000 символов.</p>
            )}
          </div>
        </div>
        <footer className={styles.footer}>
          <small>
            Демо ·{" "}
            {project
              ? "Готовый пример JPG"
              : "Для сохранения картинки нужен сериал"}
          </small>
          {project && (
            <Button onClick={() => navigate([project.ID, episode.ID, shot.ID])}>
              <PanelsTopLeft />В студию
            </Button>
          )}
        </footer>
      </main>
    </div>
  );
}
