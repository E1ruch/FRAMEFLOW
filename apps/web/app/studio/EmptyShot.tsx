import { WandSparkles } from "lucide-react";
import { Button } from "../ui";
import { useEditor } from "../model/workspace";
import styles from "./player.module.css";

const examples = {
  video:
    "Девушка в красной куртке выходит на крышу. Ветер развевает волосы, внизу загораются огни города.",
  image:
    "Ночной Токио с высоты крыши. Влажный асфальт отражает неон, на переднем плане силуэт в красной куртке.",
  voice: "Видишь огни за рекой? Там мы и встретимся.",
};
export function EmptyShot() {
  const { model, draft, updateDraft } = useEditor();
  const voice = model.Kind === "voice";
  return (
    <div className={styles.empty}>
      <div className={styles.fan} aria-hidden="true">
        {[2, 1, 8].map((n) => (
          <img key={n} alt="" src={"/api/sample/" + n} />
        ))}
      </div>
      <h2>{voice ? "Что скажет герой?" : "Что в кадре?"}</h2>
      {!draft.Prompt.trim() ? (
        <Button
          onClick={() =>
            updateDraft({
              Prompt: examples[model.Kind],
            })
          }
        >
          <WandSparkles />
          Подставить пример
        </Button>
      ) : (
        <p>Проверьте описание и нажмите «Создать»</p>
      )}
    </div>
  );
}
