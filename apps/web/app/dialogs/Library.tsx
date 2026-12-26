import { Check } from "lucide-react";
import { names, tabs, groups } from "../model/catalog";
import { useWorkspace, useEditor } from "../model/workspace";

export function Library() {
  const { tab, setTab, draft, toggleReference } = useEditor();
  const { close } = useWorkspace();
  return (
    <>
      <div className="row modes">
        {tabs.map((l, i) => (
          <button
            key={i}
            className={tab === i ? "current" : ""}
            onClick={() => setTab(i)}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="grid">
        {groups[tab].map((n) => (
          <button
            key={n}
            className={draft.Refs.includes(n) ? "active" : ""}
            onClick={() => toggleReference(n)}
          >
            <img alt="" src={"/api/sample/" + n} />
            {names[n]}
            {draft.Refs.includes(n) && <Check />}
          </button>
        ))}
      </div>
      <p>
        Первый материал определяет пример результата в демо. Выбрано:{" "}
        {draft.Refs.length}
      </p>
      <button className="primary" onClick={close}>
        Готово
      </button>
    </>
  );
}
