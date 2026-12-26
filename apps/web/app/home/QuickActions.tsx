import styles from "./home.module.css";
import { CardButton } from "../ui";
import {
  ArrowUpRight,
  Image as Picture,
  Video,
  AudioLines,
} from "lucide-react";
import { modes } from "../model/catalog";
import { useWorkspace, useEditor } from "../model/workspace";

const modeIcons = { video: Video, image: Picture, voice: AudioLines };
export function QuickActions() {
  const { selectMode } = useEditor();
  const {
    navigation: { project, episode, shot, navigate },
  } = useWorkspace();
  return (
    <>
      <h2 className={styles.startHeading}>С чего начнём?</h2>
      <section className={styles.quick} aria-label="Открыть в студии">
        {modes.map(({ label, kind, hint }) => {
          const Icon = modeIcons[kind];
          return (
            <CardButton
              key={label}
              onClick={() => {
                selectMode(kind);
                navigate([project.ID, episode.ID, shot.ID]);
              }}
            >
              <span>
                <Icon />
              </span>
              <b>{label}</b>
              <small>{hint}</small>
              <ArrowUpRight />
            </CardButton>
          );
        })}
      </section>
    </>
  );
}
