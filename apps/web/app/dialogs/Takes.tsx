import { fromTake } from "../model/graphics";
import layout from "../ui/layout.module.css";
import styles from "./dialogs.module.css";
import { Button, Card, DownloadLink, cx } from "../ui";
import { Download } from "lucide-react";
import { num, download, stage } from "../model/media";
import { useWorkspace, useEditor } from "../model/workspace";

export function Takes() {
  const { updateDraft } = useEditor();
  const {
    navigation: { shot, setViewedTake, open },
    commands: { send },
    data,
    legacy,
    close,
  } = useWorkspace();
  return (
    <>
      {!shot.Takes.length && <p>У кадра пока нет дублей.</p>}
      {shot.Takes.map((x, i) => (
        <Card key={x.ID} className={styles.take}>
          <b>
            Дубль {num(i + 1)} {shot.Selected === x.ID ? "· Основной" : ""}
          </b>
          <p>{x.Input.Prompt}</p>
          {x.VideoStatus && <small>{x.Input.Model.split("/").pop()}</small>}
          {legacy && (
            <small>
              {data.Models.find((m) => m.ID === x.Input.Model)?.Name} · {x.Cost}{" "}
              ток.
            </small>
          )}
          {x.Due ? (
            x.VideoStatus ? (
              stage(x.VideoStatus)
            ) : (
              " В работе"
            )
          ) : x.Failed ? (
            x.VideoStatus ? (
              "Ошибка генерации"
            ) : (
              " Возврат"
            )
          ) : (
            <div className={cx(layout.row, styles.buttons)}>
              <Button
                variant="secondary"
                onClick={() => {
                  setViewedTake(x.ID);
                  open("preview");
                }}
              >
                Смотреть
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  updateDraft(fromTake(x));
                  close();
                }}
              >
                В черновик
              </Button>
              {shot.Selected !== x.ID && !x.File.endsWith("mp3") && (
                <Button
                  variant="secondary"
                  onClick={() =>
                    send(
                      { Action: "select", Parent: shot.ID, Take: x.ID },
                      () => setViewedTake(x.ID),
                    )
                  }
                >
                  Сделать основным
                </Button>
              )}
              <DownloadLink
                variant="secondary"
                aria-label="Скачать"
                href={download(x)}
              >
                <Download />
              </DownloadLink>
            </div>
          )}
        </Card>
      )).reverse()}
    </>
  );
}
