import styles from "./player.module.css";
import { Button, DownloadLink, Spinner } from "../ui";
import { ChevronDown, Layers, Download } from "lucide-react";
import { num, file } from "../model/media";
import { useWorkspace } from "../model/workspace";
import { Preview } from "./Preview";

export function Player() {
  const {
    refresh,
    navigation: { take, shot, open, pending, latest },
  } = useWorkspace();
  return (
    <div role="region" aria-label="Просмотр кадра" className={styles.modalHero}>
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
          <DownloadLink href={file(take) + "?download"}>
            <Download />
            Скачать
          </DownloadLink>
        )}
      </div>
      {pending && !refresh && (
        <div role="status" className={styles.status}>
          <Spinner label={null} />
          Создаём тестовый дубль…
        </div>
      )}
      {latest?.Failed && (
        <div role="status" className={styles.status}>
          Ошибка генерации. Резерв возвращён.
        </div>
      )}
    </div>
  );
}
