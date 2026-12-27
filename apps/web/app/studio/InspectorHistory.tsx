import { Button, cx } from "../ui";
import { useWorkspace } from "../model/workspace";
import { cover, num } from "../model/media";
import { History, Image, Check } from "lucide-react";
import styles from "./player.module.css";

export function InspectorHistory() {
  const { navigation: { shot, take, open, setViewedTake } } = useWorkspace();
  return <section className={styles.history} aria-label="Последние дубли">
    <div className={styles.panelHeading}>
      <span><History size={15} /> Последние дубли</span>
      <Button onClick={() => open("takes")} title="Открыть полную историю">Все · {shot.Takes.length}</Button>
    </div>
    {!shot.Takes.length && <p>Готовые и неудачные попытки отображаются здесь.</p>}
    {shot.Takes.slice(-5).reverse().map(t => {
      const i = shot.Takes.indexOf(t) + 1;
      const src = cover(t);
      return <Button key={t.ID} className={cx(styles.historyItem, take?.ID === t.ID && styles.historyActive)} onClick={() => setViewedTake(t.ID)} disabled={!!t.Due || t.Failed} aria-label={"Посмотреть дубль " + i}>
        <span className={styles.historyThumb}>{src && !t.Due && !t.Failed ? <img src={src} alt="" /> : <Image size={20} />}</span>
        <span><b>Дубль {num(i)}</b><small>{t.Due ? "Генерация…" : t.Failed ? "Ошибка" : shot.Selected === t.ID ? "Основной" : "Готов"}</small></span>
        {shot.Selected === t.ID && <Check size={16} />}
      </Button>;
    })}
  </section>;
}
