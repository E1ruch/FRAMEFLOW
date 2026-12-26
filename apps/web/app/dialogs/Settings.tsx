import { Button } from "../ui";
import { RectangleHorizontal, Check, Box } from "lucide-react";
import { useWorkspace, useEditor } from "../model/workspace";

export function ModelPicker() {
  const { model, draft, updateDraft } = useEditor();
  const { data, close } = useWorkspace();
  return (
    <>
      <p>Тестовые модели · цена за один дубль</p>
      {data.Models.filter((m) => m.Kind === model.Kind).map((m) => (
        <Button
          variant="option"
          key={m.ID}
          aria-pressed={m.ID === draft.Model}
          onClick={() => {
            updateDraft({ Model: m.ID });
            close();
          }}
        >
          <Box />
          {m.Name}
          <small>{m.Price} ток.</small>
          {m.ID === draft.Model && <Check />}
        </Button>
      ))}
    </>
  );
}
export function FormatPicker() {
  const { draft, updateDraft } = useEditor();
  const { close } = useWorkspace();
  return (
    <>
      {["wide", "tall"].map((f, i) => (
        <Button
          key={f}
          aria-pressed={draft.Format === f}
          variant="option"
          onClick={() => {
            updateDraft({ Format: f });
            close();
          }}
        >
          <RectangleHorizontal />
          {i ? "9:16 · Вертикальное" : "16:9 · Горизонтальное"}
          {draft.Format === f && <Check />}
        </Button>
      ))}
      <p>Длительность тестового видео — 5 секунд.</p>
    </>
  );
}
