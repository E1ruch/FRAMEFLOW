import { useRef, useState, useEffect, useId } from "react";
import { Check, Maximize2, Minimize2 } from "lucide-react";
import { Button, TextArea } from "../ui";
import {
  attachment,
  suggestions,
  mentionLabels,
  type Mention,
} from "../model/mentions";
import { Portrait } from "../shared/Portrait";
import { useEditor, useWorkspace } from "../model/workspace";
import styles from "./composer.module.css";

export function Prompt() {
  const { draft, kind, updateDraft, promptSuffix, characters, locations } =
    useEditor();
  const { legacy } = useWorkspace();
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const [cursor, setCursor] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const total = draft.Prompt.length + promptSuffix.length;
  const voice = kind === "voice";
  const query =
    cursor !== null && !voice
      ? draft.Prompt.slice(0, cursor).match(
          /(?:^|[\s(«“"])@([^@\n]{0,80})$/u,
        )?.[1]
      : undefined;
  const after = cursor === null ? "" : draft.Prompt.slice(cursor);
  const separator = /^[\s.,!?;:…)»”"]/u.test(after) ? "" : " ";
  const loading =
    characters.status === "loading" || locations.status === "loading";
  const matches =
    query !== undefined && !loading
      ? suggestions(
          draft,
          characters.items,
          locations.items,
          legacy,
          query,
          4000 - draft.Prompt.length + query.length - separator.length,
        )
      : [];
  const selected = matches[active] ?? matches[0];
  const optionId = selected ? id + "-" + selected.key : undefined;
  const empty = query !== undefined && !selected && !query.includes(" ");
  useEffect(() => {
    if (optionId)
      document.getElementById(optionId)?.scrollIntoView({ block: "nearest" });
  }, [optionId]);
  function insert(option: Mention) {
    if (query === undefined || cursor === null) return;
    const before =
      draft.Prompt.slice(0, cursor - query.length) + option.name + separator;
    updateDraft({ Prompt: before + after, ...attachment(draft, option) });
    setCursor(null);
    requestAnimationFrame(() => {
      field.current?.focus();
      const caret = before.length + (after.startsWith(" ") ? 1 : 0);
      field.current?.setSelectionRange(caret, caret);
    });
  }
  return (
    <div className={styles.prompt} data-expanded={expanded}>
      <TextArea
        ref={field}
        rows={2}
        value={draft.Prompt}
        maxLength={4000}
        aria-label="Описание кадра"
        aria-autocomplete={voice ? undefined : "list"}
        aria-controls={selected ? id : undefined}
        aria-activedescendant={optionId}
        placeholder={
          voice
            ? "Введите реплику персонажа…"
            : "Опишите сцену. Введите @ для выбора персонажа или локации…"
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
          if (expanded && !selected && !empty && event.key === "Escape") {
            event.preventDefault();
            setExpanded(false);
          }
          if ((selected || empty) && event.key === "Escape")
            event.preventDefault();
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
      <div className={styles.tools}>
        <Button
          aria-label={expanded ? "Свернуть поле" : "Развернуть поле"}
          title={expanded ? "Свернуть поле (Esc)" : "Развернуть поле"}
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
            field.current?.focus({ preventScroll: true });
          }}
        >
          {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </Button>
        {(expanded || total >= 3500) && <small>{total}/4000</small>}
      </div>
      {empty && (
        <div className={styles.suggestions} role="status">
          {loading
            ? "Загружаем материалы…"
            : characters.status === "error" || locations.status === "error"
              ? "Не удалось загрузить библиотеку. Откройте «Материалы» и повторите."
              : !legacy && !characters.items.length && !locations.items.length
                ? "Создайте персонажа или локацию в «Материалах»."
                : "Нет подходящих материалов"}
        </div>
      )}
      {selected && (
        <div
          role="listbox"
          aria-label="Упомянуть материал"
          id={id}
          className={styles.suggestions}
        >
          {matches.map((option) => (
            <Button
              role="option"
              aria-selected={option === selected}
              id={id + "-" + option.key}
              key={option.key}
              tabIndex={-1}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insert(option)}
            >
              <span className={styles.cover}>
                {option.type === "demo" ? (
                  <img src={"/api/sample/" + option.ref} alt="" />
                ) : (
                  <Portrait
                    photo={option.item.photos[0]}
                    location={option.type === "location"}
                  />
                )}
              </span>
              <span className={styles.mentionName}>{option.name}</span>
              <small>{mentionLabels[option.type]}</small>
              {option.attached && <Check size={15} aria-label="Прикреплено" />}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
