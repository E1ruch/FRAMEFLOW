import styles from "./player.module.css";
import { Button, DownloadLink, Spinner } from "../ui";
import { ChevronDown, Layers, Download } from "lucide-react";
import { num, download, stage } from "../model/media";
import { useWorkspace } from "../model/workspace";
import { Preview } from "./Preview";

export function Player() {
  const {
    refresh,
    sendingShot,
    navigation: { take, shot, open, pending, latest },
  } = useWorkspace();
  return (
    <div role="region" aria-label="Просмотр кадра" className={styles.player}>
      {(take || (!pending && !latest?.Failed)) && (
        <Preview key={take?.ID || shot.ID} take={take} />
      )}
      <div className={styles.overlay}>
        <Button onClick={() => open("takes")}>
          <Layers />
          {take ? "Дубль " + num(shot.Takes.indexOf(take) + 1) : "Дубли"}
          <ChevronDown />
        </Button>
        {take && (
          <DownloadLink href={download(take)}>
            <Download />
            Скачать
          </DownloadLink>
        )}
      </div>
      {(pending || sendingShot === shot.ID) && !refresh && (
        <div role="status" className={styles.status}>
          <Spinner label={null} />
          {latest?.VideoStatus && latest.Due
            ? stage(latest.VideoStatus)
            : sendingShot === shot.ID
              ? "Отправляем…"
              : "Создаём тестовый дубль…"}
        </div>
      )}
      {latest?.Failed && !pending && sendingShot !== shot.ID && (
        <div role="status" className={styles.status}>
          {latest.VideoStatus
            ? latest.File.endsWith(".wav") ? "Не удалось озвучить реплику." : "Не удалось создать видео."
            : "Ошибка генерации. Резерв возвращён."}
        </div>
      )}
    </div>
  );
}
