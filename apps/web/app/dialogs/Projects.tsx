import { Button, Input } from "../ui";
import { Clapperboard, Plus, Check } from "lucide-react";
import { useEditor, useWorkspace } from "../model/workspace";

export function ProjectPicker() {
  const {
    navigation: { projects, project, selectProject, open },
  } = useWorkspace();
  return (
    <>
      {projects.map((x) => (
        <Button
          variant="option"
          aria-pressed={x === project}
          key={x.ID}
          onClick={() => selectProject(x)}
        >
          <Clapperboard />
          {x.Name}
          {x === project && <Check />}
        </Button>
      ))}
      <Button variant="primary" onClick={() => open("project")}>
        <Plus />
        Создать сериал
      </Button>
    </>
  );
}
export function CreateForm() {
  const {
    navigation: { modal, project, navigate },
    commands: { busy, send },
  } = useWorkspace();
  const { startImage } = useEditor();
  if (modal !== "project" && modal !== "imageProject" && modal !== "episode")
    return null;
  const action = modal === "episode" ? "episode" : "project";
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const Name = String(new FormData(event.currentTarget).get("name"));
        send(
          { Action: action, Name, Parent: project?.ID || "" },
          (id, result) => {
            if (modal === "imageProject") {
              const created = result.State.Projects.find((x) => x.ID === id);
              if (created) startImage(created.Episodes[0].Shots[0].ID);
              navigate([id], "image");
              return;
            }
            navigate(action === "project" ? [id] : [project.ID, id]);
          },
        );
      }}
    >
      <Input
        autoFocus
        name="name"
        aria-label="Название"
        required
        maxLength={100}
        placeholder="Введите название"
        defaultValue={
          modal === "episode" ? "Серия " + (project.Episodes.length + 1) : ""
        }
      />
      <Button disabled={busy} type="submit" variant="primary">
        Создать
      </Button>
    </form>
  );
}
