import styles from "./dialogs.module.css";
import { Button, SegmentedControl } from "../ui";
import { Check } from "lucide-react";
import { names, tabs, groups } from "../model/catalog";
import { useWorkspace, useEditor } from "../model/workspace";

export function Library() {
  const { tab, setTab, draft, toggleReference } = useEditor();
  const { close } = useWorkspace();
  return (
    <>
      <SegmentedControl
        label="Категория материалов"
        options={tabs.map((label, value) => ({ label, value }))}
        value={tab}
        onChange={setTab}
      />
      <div className={styles.grid}>
        {groups[tab].map((n) => (
          <Button
            key={n}
            aria-pressed={draft.Refs.includes(n)}
            onClick={() => toggleReference(n)}
          >
            <img alt="" src={"/api/sample/" + n} />
            {names[n]}
            {draft.Refs.includes(n) && <Check />}
          </Button>
        ))}
      </div>
      <p>
        Первый материал определяет пример результата в демо. Выбрано:{" "}
        {draft.Refs.length}
      </p>
      <Button variant="primary" onClick={close}>
        Готово
      </Button>
    </>
  );
}
