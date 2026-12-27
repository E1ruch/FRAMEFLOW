import { Portrait } from "../shared/Portrait";
import { X } from "lucide-react";
import { Button } from "../ui";
import { names } from "../model/catalog";
import { useEditor } from "../model/workspace";
import styles from "./composer.module.css";

export function References() {
  const {
    draft: { Refs },
    toggleReference,
    cast,
    places,
    setPlaces,
    setCast,
    graphic,
    updateDraft,
  } = useEditor();

  return (
    <div className={styles.references}>
      {graphic && (
        <Button
          className={styles.thumb}
          aria-label={"Убрать стиль " + graphic.name}
          title="Убрать стиль графики"
          onClick={() => updateDraft({ graphic: undefined })}
        >
          <img src={"/graphics/" + graphic.id + ".webp"} alt="" />
          <span>{graphic.name}</span>
          <X size={12} />
        </Button>
      )}
      {places.map((item) => (
        <Button
          key={item.id}
          className={styles.thumb}
          aria-label={"Убрать локацию " + item.name}
          title={"Убрать из кадра · " + item.name}
          onClick={() =>
            setPlaces(places.filter((x) => x.id !== item.id).map((x) => x.id))
          }
        >
          <Portrait location photo={item.photos[0]} />
          <span>{item.name}</span>
          <X size={12} />
        </Button>
      ))}
      {cast.map((item) => (
        <Button
          key={item.id}
          className={styles.thumb}
          aria-label={"Убрать персонажа " + item.name}
          title={"Убрать из кадра · " + item.name}
          onClick={() =>
            setCast(cast.filter((x) => x.id !== item.id).map((x) => x.id))
          }
        >
          <Portrait photo={item.photos[0]} />
          <span>{item.name}</span>
          <X size={12} />
        </Button>
      ))}
      {Refs.map((n) => (
        <Button
          key={n}
          className={styles.thumb}
          aria-label={"Убрать материал " + names[n]}
          title={names[n]}
          onClick={() => toggleReference(n)}
        >
          <img src={"/api/sample/" + n} alt="" />
          <span>{names[n]}</span>
          <X size={12} />
        </Button>
      ))}
    </div>
  );
}
