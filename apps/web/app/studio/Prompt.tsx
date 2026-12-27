import { useRef, useState, useEffect, useId } from "react";
import { Button, TextArea } from "../ui";
import { names } from "../model/catalog";
import { useEditor } from "../model/workspace";
import styles from "./composer.module.css";

export function Prompt() {
  const { draft, model, updateDraft } = useEditor();
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const [cursor, setCursor] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const voice = model.Kind === "voice";
  const match =
    cursor !== null && !voice
      ? draft.Prompt.slice(0, cursor).match(/(?:^|\s)@([\p{L}\d]*)$/u)
      : null;
  const matches = match
    ? names
        .map((_, n) => n)
        .filter(
          (n) =>
            n > 0 &&
            draft.Prompt.length - match[1].length + names[n].length + 1 <=
              4000 &&
            names[n].toLowerCase().startsWith(match[1].toLowerCase()),
        )
        .sort(
          (a, b) =>
            Number(draft.Refs.includes(b)) - Number(draft.Refs.includes(a)),
        )
    : [];
  const selected = matches[active] ?? matches[0];
  useEffect(() => {
    if (selected)
      document
        .getElementById(id + "-" + selected)
        ?.scrollIntoView({ block: "nearest" });
  }, [selected, id]);
  function insert(n: number) {
    if (!match || cursor === null) return;
    const before =
      draft.Prompt.slice(0, cursor - match[1].length) + names[n] + " ";
    const Prompt = before + draft.Prompt.slice(cursor);
    if (Prompt.length > 4000) return;
    updateDraft({
      Prompt,
      Refs: draft.Refs.includes(n) ? draft.Refs : [...draft.Refs, n],
    });
    setCursor(null);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(before.length, before.length);
    });
  }
  return (
    <div className={styles.prompt}>
      <TextArea
        ref={field}
        value={draft.Prompt}
        maxLength={4000}
        aria-label="Описание кадра"
        aria-autocomplete={voice ? undefined : "list"}
        aria-controls={selected ? id : undefined}
        aria-activedescendant={selected ? id + "-" + selected : undefined}
        placeholder={
          voice
            ? "Введите реплику персонажа…"
            : "Опишите сцену. Введите @, чтобы добавить материал"
        }
        onChange={(event) => {
          updateDraft({ Prompt: event.target.value });
          setCursor(event.target.selectionStart);
          setActive(0);
        }}
        onBlur={() => setCursor(null)}
        onSelect={(event) => {
          if (
            cursor !== null &&
            (event.currentTarget.selectionStart !== cursor ||
              event.currentTarget.selectionEnd !== cursor)
          )
            setCursor(null);
        }}
        onClick={() => setCursor(null)}
        aria-keyshortcuts="Control+Enter Meta+Enter"
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (selected && event.key === "Escape") event.preventDefault();
          if (
            ["Escape", "ArrowLeft", "ArrowRight", "Home", "End"].includes(
              event.key,
            )
          )
            setCursor(null);
          if (!selected) return;
          if (event.key === "Enter") {
            event.preventDefault();
            insert(selected);
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setActive(
              (matches.indexOf(selected) +
                (event.key === "ArrowDown" ? 1 : -1) +
                matches.length) %
                matches.length,
            );
          }
        }}
      />
      {selected && (
        <div
          role="listbox"
          aria-label="Упомянуть материал"
          id={id}
          className={styles.suggestions}
        >
          {matches.map((n) => (
            <Button
              role="option"
              aria-selected={n === selected}
              id={id + "-" + n}
              key={n}
              tabIndex={-1}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insert(n)}
            >
              <img src={"/api/sample/" + n} alt="" />
              {names[n]}
              {draft.Refs.includes(n) && <small>Выбрано</small>}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
