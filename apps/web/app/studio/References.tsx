import { LibraryBig, X } from "lucide-react";
import { Button } from "../ui";
import { names } from "../model/catalog";
import { useEditor, useWorkspace } from "../model/workspace";
import styles from "./composer.module.css";

export function References() {
  const {
    draft: { Refs },
    toggleReference,
  } = useEditor();
  const {
    navigation: { open },
  } = useWorkspace();
  return (
    <div className={styles.references}>
      <Button
        className={styles.library}
        aria-label="Библиотека материалов"
        onClick={() => open("library")}
      >
        <LibraryBig />
        Библиотека
        {Refs.length ? (
          <span>{Refs.length}</span>
        ) : (
          <span className={styles.samples}>
            {[1, 2, 3].map((n) => (
              <img key={n} alt="" src={"/api/sample/" + n} />
            ))}
          </span>
        )}
      </Button>
      {Refs.map((n) => (
        <Button
          key={n}
          className={styles.thumb}
          aria-label={"Убрать материал " + names[n]}
          onClick={() => toggleReference(n)}
        >
          <img alt="" src={"/api/sample/" + n} />
          {names[n]}
          <X size={14} />
        </Button>
      ))}
    </div>
  );
}
