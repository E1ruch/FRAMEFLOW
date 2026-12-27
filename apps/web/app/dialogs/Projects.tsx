import styles from "./dialogs.module.css";
import { Button, Input } from "../ui";
import { useWorkspace } from "../model/workspace";

export function CreateForm() {
  const {
    navigation: { panel, project, navigate },
    close,
    commands: { busy, send },
  } = useWorkspace();
  if (panel !== "project" && panel !== "episode") return null;
  const action = panel === "episode" ? "episode" : "project";
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const Name = String(new FormData(event.currentTarget).get("name"));
        send({ Action: action, Name, Parent: project?.ID || "" }, (id) => {
          navigate(action === "project" ? [id] : [project.ID, id]);
        });
      }}
    >
      <label>
        Название
        <Input
          disabled={busy}
          name="name"
          aria-label="Название"
          required
          maxLength={100}
          placeholder={
            panel === "episode" ? "Название серии" : "Название сериала"
          }
          defaultValue={
            panel === "episode" ? "Серия " + (project.Episodes.length + 1) : ""
          }
        />
      </label>
      <div className={styles.footer}>
        <Button disabled={busy} variant="secondary" onClick={close}>
          Отмена
        </Button>
        <Button disabled={busy} type="submit" variant="primary">
          {busy ? "Создаём…" : "Создать"}
        </Button>
      </div>
    </form>
  );
}
