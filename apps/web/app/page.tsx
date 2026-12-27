import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Clapperboard, Film, Layers, Play, Plus } from "lucide-react";
import styles from "./landing.module.css";
import { PublicBrand } from "./auth/PublicBrand";

export default function Landing() {
  return (
    <main className={styles.landing}>
      <header className={styles.header}>
        <PublicBrand />
        <nav aria-label="Вход и регистрация">
          <Link href="/login" className={styles.login}>Войти</Link>
          <Link href="/register" className={styles.primary}>Регистрация <ArrowUpRight size={15}/></Link>
        </nav>
      </header>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <div className={styles.kicker}><span/> Студия ИИ-сериалов</div>
          <h1>От идеи<br/>до <span>первой серии.</span></h1>
          <p>Создавайте истории по кадрам, собирайте персонажей и сцены в одном рабочем пространстве. Ваш замысел всегда перед глазами.</p>
          <div className={styles.actions}>
            <Link href="/register" className={styles.primary}>Начать создавать <ArrowUpRight size={18}/></Link>
            <a href="#workspace" className={styles.secondary}>Как выглядит студия <ArrowDownRight size={17}/></a>
          </div>
        </div>
        <figure id="workspace" className={styles.workspace}>
          <div className={styles.workspaceTop}>
            <div className={styles.windowDots} aria-hidden="true"><i/><i/><i/></div>
            <span>Frameflow / Рабочая область</span>
            <small>Пример раскадровки</small>
          </div>
          <div className={styles.workspaceBody}>
            <aside aria-hidden="true" className={styles.mockNav}>
              <b><Clapperboard size={17}/> Ночной город</b>
              <span>Серии</span>
              <div><Film size={15}/> Серия 1 <small>3</small></div>
              <span className={styles.newSeries}><Plus size={14}/> Новая серия</span>
            </aside>
            <div className={styles.mockMain}>
              <div className={styles.mockHeading}><b>Серия 1</b><span><Layers size={14}/> Кадры</span></div>
              <div className={styles.stills}>
                {[["01","Город"],["02","Героиня"],["03","Погоня"]].map(([n,name])=><div key={n} className={styles.still}>
                  <img src={"/landing/scene-"+n+".jpg"} alt={name} width={480} height={300}/>
                  <span>{n}</span><small><Play size={11}/> {name}</small>
                </div>)}
              </div>
              <div className={styles.mockComposer} aria-hidden="true">
                <p>Ночь. Дождь отражает неон, героиня выходит из тени...</p>
                <div><span>Материалы</span><span>Камера</span><span>Формат</span><b>Кадр 02 <ArrowUpRight size={14}/></b></div>
              </div>
            </div>
          </div>
          <figcaption className={styles.caption}>Иллюстрация рабочего процесса: сцены, кадры и черновик описания.</figcaption>
        </figure>
      </section>
      <section className={styles.workflow} aria-label="Как работает Frameflow">
        <p>Всё начинается с истории.</p>
        <ol>
          <li><span>01</span><div><h2>Сериал</h2><p>Разделите историю на серии.</p></div></li>
          <li><span>02</span><div><h2>Кадры</h2><p>Опишите сцены и продумайте визуальный ряд.</p></div></li>
          <li><span>03</span><div><h2>Монтаж</h2><p>Соберите готовые материалы в свою историю.</p></div></li>
        </ol>
      </section>
      <footer className={styles.footer}><PublicBrand/><Link href="/register">Начать создавать <ArrowUpRight size={15}/></Link></footer>
    </main>
  );
}
