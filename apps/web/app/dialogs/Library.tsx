import { Materials } from "./Materials";
import { Check } from "lucide-react";
import { graphics } from "../model/graphics";
import styles from "./dialogs.module.css";
import { Button, SegmentedControl } from "../ui";
import { useWorkspace, useEditor } from "../model/workspace";

const categories = ["Графика", "Персонажи", "Локации"];

export function Library() {
  const { tab, setTab, graphic, updateDraft, characters, locations } =
    useEditor();
  const { close, legacy } = useWorkspace();
  const library = tab === 1 ? characters : locations;
  if (tab !== 0 && library.editing) return <Materials location={tab === 2} />;
  return (
    <>
      <SegmentedControl
        label="Категория материалов"
        options={categories.map((label, value) => ({ label, value }))}
        value={tab}
        onChange={setTab}
      />
      {tab === 0 ? (
        <>
          <div
            className={styles.presets}
            role="group"
            aria-label="Стиль графики"
          >
            {graphics.map((item) => {
              const selected = graphic?.id === item.id;
              return (
                <Button
                  key={item.id}
                  className={styles.preset}
                  aria-pressed={selected}
                  aria-label={item.name}
                  title={item.detail}
                  onClick={() =>
                    updateDraft({ graphic: selected ? undefined : item.id })
                  }
                >
                  <img src={"/graphics/" + item.id + ".webp"} alt="" />
                  <span>{item.name}</span>
                  {selected && <Check size={16} aria-hidden="true" />}
                </Button>
              );
            })}
          </div>
          <p className={styles.hint}>
            Стиль добавится к описанию видео.
            {legacy ? " В демо клип останется прежним." : ""}
          </p>
        </>
      ) : (
        <Materials key={tab} location={tab === 2} />
      )}
      <Button variant="primary" onClick={close}>
        Готово
      </Button>
    </>
  );
}
