import { type Project } from "./types";
import { selectedTake } from "./media";

export function resolveSelection(
  projects: Project[],
  selection: string[],
  viewedId: string,
) {
  const project = projects.find((x) => x.ID === selection[0]) || projects[0],
    episode =
      project?.Episodes.find((x) => x.ID === selection[1]) ||
      project?.Episodes[0];
  const shot =
    episode?.Shots.find((x) => x.ID === selection[2]) ||
    episode?.Shots[
      project === projects[0] &&
      episode === project.Episodes[0] &&
      episode.Shots.length >= 7
        ? 2
        : 0
    ];
  const shotNumber = episode?.Shots.indexOf(shot) + 1,
    latest = shot?.Takes.at(-1),
    pending = !!shot?.Takes.some((t) => t.Due);
  const take =
    shot?.Takes.find((x) => x.ID === viewedId && !x.Due && !x.Failed) ||
    (shot && selectedTake(shot));

  return { project, episode, shot, shotNumber, latest, pending, take };
}
