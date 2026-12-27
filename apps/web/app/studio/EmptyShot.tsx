import { WandSparkles } from "lucide-react";
import { Button } from "../ui";
import { useEditor, useWorkspace } from "../model/workspace";
import styles from "./player.module.css";

const examples = {
  video:
    "Девушка в красной куртке выходит на крышу. Ветер развевает волосы, внизу загораются огни города.",
  image:
    "Ночной Токио с высоты крыши. Влажный асфальт отражает неон, на переднем плане силуэт в красной куртке.",
  voice: "Видишь огни за рекой? Там мы и встретимся.",
};
export function EmptyShot() {
  const { kind, draft, updateDraft } = useEditor();
  const {legacy}=useWorkspace();
  const voice = kind === "voice";
  return (
    <div className={styles.empty}>
      <h2>{voice ? "Что скажет герой?" : "Что в кадре?"}</h2>
      {!draft.Prompt.trim() ? (
        <Button
          onClick={() =>
            updateDraft({
              Prompt: examples[kind],
            })
          }
        >
          <WandSparkles />
          Подставить пример
        </Button>
      ) : (
        <p>{legacy?"Проверьте описание и нажмите «Создать»":"Описание сохранено в черновике."}</p>
      )}
    </div>
  );
}
