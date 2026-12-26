import { ChevronDown, Layers, Download, LoaderCircle } from "lucide-react";
import { num, file } from "../model/media";
import { useWorkspace } from "../model/workspace";
import { Preview } from "./Preview";

export function Player() {
  const {
    navigation: { take, shot, open, pending, latest },
  } = useWorkspace();
  return (
    <div className="hero">
      <Preview key={take?.ID || shot.ID} take={take} />
      <div className="overlay">
        <button onClick={() => open("takes")}>
          <Layers />
          {take ? "Дубль " + num(shot.Takes.indexOf(take) + 1) : "Дубли"}
          <ChevronDown />
        </button>
        {take && (
          <a href={file(take) + "?download"} download>
            <Download />
            Скачать
          </a>
        )}
      </div>
      {pending && (
        <div role="status" className="status">
          <LoaderCircle aria-label="Загрузка" className="spin" />
          Создаём тестовый дубль…
        </div>
      )}
      {latest?.Failed && (
        <div role="status" className="status">
          Ошибка генерации. Резерв возвращён.
        </div>
      )}
    </div>
  );
}
