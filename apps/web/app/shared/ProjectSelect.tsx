import { useWorkspace } from "../model/workspace";

export function ProjectSelect() {
  const {
    navigation: { projects, project, selectProject },
  } = useWorkspace();
  return (
    <select
      aria-label="Мои сериалы"
      title={project.Name}
      value={project.ID}
      onChange={(event) => {
        const next = projects.find((p) => p.ID === event.target.value);
        if (next) selectProject(next);
      }}
    >
      {projects.map((p) => (
        <option key={p.ID} value={p.ID}>
          {p.Name}
        </option>
      ))}
    </select>
  );
}
