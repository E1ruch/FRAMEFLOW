import {
  ArrowDownLeft,
  ArrowUpRight,
  MoveRight,
  Focus,
  Camera as CameraIcon,
} from "lucide-react";
import { Button } from "../ui";
import { useEditor, useWorkspace } from "../model/workspace";

export const moves = [
  {
    label: "Наезд",
    text: "Камера медленно приближается к герою.",
    icon: ArrowDownLeft,
  },
  {
    label: "Отъезд",
    text: "Камера плавно отдаляется, открывая общий план.",
    icon: ArrowUpRight,
  },
  {
    label: "Панорама",
    text: "Камера плавно поворачивается слева направо.",
    icon: MoveRight,
  },
  { label: "Слежение", text: "Камера следует за героем.", icon: Focus },
  { label: "Статичный план", text: "Камера неподвижна.", icon: CameraIcon },
];
export function Camera() {
  const { draft, updateDraft } = useEditor();
  const { close } = useWorkspace();
  return (
    <>
      <p>
        Выберите подсказку для описания сцены. В демо видео остаётся статичным.
      </p>
      {moves.map(({ label, text, icon: Icon }) => {
        const next = draft.Prompt + (draft.Prompt ? "\n" : "") + text;
        return (
          <Button
            key={label}
            variant="option"
            disabled={next.length > 4000}
            onClick={() => {
              updateDraft({ Prompt: next });
              close();
            }}
          >
            <Icon />
            {label}
          </Button>
        );
      })}
      {draft.Prompt.length > 3940 && (
        <p>
          В описании осталось {4000 - draft.Prompt.length} из 4000 символов.
        </p>
      )}
    </>
  );
}
