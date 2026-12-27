import { Characters } from "./Characters";
import { Check, Images, UsersRound, MapPin } from "lucide-react";
import { graphics } from "../model/graphics";
import styles from "./dialogs.module.css";
import { Button, SegmentedControl } from "../ui";
import { useWorkspace, useEditor } from "../model/workspace";

const categories = [
  { label: "Графика", icon: Images, empty: "" },
  { label: "Персонажи", icon: UsersRound, empty: "Персонажей пока нет" },
  { label: "Локации", icon: MapPin, empty: "Локаций пока нет" },
];

export function Library() {
  const { tab, setTab, graphic, updateDraft, characters } = useEditor();
  const { close, legacy } = useWorkspace();
  const { icon: Icon, empty } = categories[tab];
  if (tab === 1 && characters.editing) return <Characters />;
  return (
    <>
      <SegmentedControl
        label="Категория материалов"
        options={categories.map(({ label }, value) => ({ label, value }))}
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
            Стиль добавится к описанию видео.{legacy?" В демо клип останется прежним.":""}
          </p>
        </>
      ) : tab === 1 ? (
        <Characters />
      ) : (
        <div role="status" className={styles.empty}>
          <Icon size={28} strokeWidth={1.5} />
          {empty}
        </div>
      )}
      <Button variant="primary" onClick={close}>
        Готово
      </Button>
    </>
  );
}
