import { Download } from "lucide-react";
import { num, file } from "../model/media";
import { useWorkspace, useEditor } from "../model/workspace";

export function Takes() {
  const { updateDraft } = useEditor();
  const {
    navigation: { shot, setViewedTake },
    commands: { send },
    data,
    close,
  } = useWorkspace();
  return (
    <>
      {!shot.Takes.length && <p>У кадра пока нет дублей.</p>}
      {shot.Takes.map((x, i) => (
        <div key={x.ID} className="take">
          <b>
            Дубль {num(i + 1)} {shot.Selected === x.ID ? "· Основной" : ""}
          </b>
          <p>{x.Input.Prompt}</p>
          <small>
            {data.Models.find((m) => m.ID === x.Input.Model)?.Name} · {x.Cost}{" "}
            ток.
          </small>
          {x.Due ? (
            " В работе"
          ) : x.Failed ? (
            " Возврат"
          ) : (
            <div className="row">
              <button
                onClick={() => {
                  setViewedTake(x.ID);
                  close();
                }}
              >
                Смотреть
              </button>
              <button
                onClick={() => {
                  updateDraft(x.Input);
                  close();
                }}
              >
                В черновик
              </button>
              {shot.Selected !== x.ID && !x.File.endsWith("mp3") && (
                <button
                  onClick={() =>
                    send(
                      { Action: "select", Parent: shot.ID, Take: x.ID },
                      () => setViewedTake(x.ID),
                    )
                  }
                >
                  Сделать основным
                </button>
              )}
              <a aria-label="Скачать" download href={file(x) + "?download"}>
                <Download />
              </a>
            </div>
          )}
        </div>
      )).reverse()}
    </>
  );
}
