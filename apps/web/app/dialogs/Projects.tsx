import { useState } from "react";
import { Trash2 } from "lucide-react";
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

export function EditForm() {
  const {
    navigation: { modal, project, episode, navigate, open, view },
    commands: { busy, send, clearError },
    close,
  } = useWorkspace();
  const isEpisode = modal === "editEpisode";
  const target = isEpisode ? episode : project;
  const [name, setName] = useState(target.Name);
  const [confirming, setConfirming] = useState(false);
  const Parent = project.ID;
  const generating = (isEpisode ? [episode] : project.Episodes).some((item) =>
    item.Shots.some((shot) => shot.Takes.some((take) => take.Due)),
  );
  if (confirming) {
    return (
      <>
        <p>
          Удалить {isEpisode ? "серию" : "сериал"} «{target.Name}» вместе со
          всеми {isEpisode ? "кадрами и дублями" : "сериями, кадрами и дублями"}
          ? Восстановить их в редакторе не получится.
        </p>
        <div className={styles.footer}>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              clearError();
              setConfirming(false);
            }}
          >
            Отмена
          </Button>
          <Button
            className={styles.confirm}
            disabled={busy || generating}
            onClick={() =>
              send(
                isEpisode
                  ? { Action: "deleteEpisode", Parent, Episode: episode.ID }
                  : { Action: "deleteProject", Parent },
                () => navigate(isEpisode ? [Parent] : []),
              )
            }
          >
            {busy ? "Удаляем…" : "Удалить"}
          </Button>
        </div>
      </>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const Name = name.trim();
        if (!Name) return;
        send(
          isEpisode
            ? { Action: "renameEpisode", Parent, Episode: episode.ID, Name }
            : { Action: "renameProject", Parent, Name },
          () => open(view),
        );
      }}
    >
      <label>
        Название
        <Input
          aria-label="Название"
          name="name"
          disabled={busy}
          required
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className={styles.footer}>
        <Button variant="secondary" disabled={busy} onClick={close}>
          Отмена
        </Button>
        <Button variant="primary" type="submit" disabled={busy || !name.trim()}>
          {busy ? "Сохраняем…" : "Сохранить"}
        </Button>
      </div>
      {generating && (
        <p>
          Чтобы удалить {isEpisode ? "серию" : "сериал"}, дождитесь завершения
          генерации.
        </p>
      )}
      <Button
        className={styles.remove}
        disabled={busy || generating}
        onClick={() => {
          clearError();
          setConfirming(true);
        }}
      >
        <Trash2 size={16} />
        {isEpisode ? "Удалить серию" : "Удалить сериал"}
      </Button>
    </form>
  );
}
