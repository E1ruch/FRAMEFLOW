"use client";
import { useEffect, useRef, useState, ReactNode } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Clapperboard,
  ChevronDown,
  ChevronRight,
  Plus,
  Users,
  MapPin,
  Shirt,
  Layers,
  Coins,
  Menu,
  Download,
  Maximize,
  Play,
  Pause,
  Image as Picture,
  Video,
  Mic,
  Paperclip,
  RectangleHorizontal,
  Sparkles,
  Check,
  X,
  History,
  CircleHelp,
  Film,
  LoaderCircle,
  AudioLines,
  Box,
  FolderOpen,
} from "lucide-react";
type Input = { Model: string; Prompt: string; Format: string; Refs: number[] };
type Take = {
  ID: string;
  Input: Input;
  File: string;
  Cost: number;
  Due: number;
  Failed: boolean;
};
type Shot = { ID: string; Selected: string; Takes: Take[] };
type Episode = { ID: string; Name: string; Shots: Shot[] };
type Project = { ID: string; Name: string; Episodes: Episode[] };
type ResponseData = {
  User: string;
  Users: string[];
  ID: string;
  Models: { ID: string; Name: string; Kind: string; Price: number }[];
  State: {
    Revision: number;
    Projects: Project[];
    Available: number;
    Reserved: number;
    Ledger: { Reason: string; Available: number; Reserved: number }[];
  };
};
const names = [
  "",
  "Аки",
  "Переулок",
  "Кен",
  "Автомобиль",
  "Токио",
  "Чип",
  "Взгляд",
  "Крыша",
];
const tabs = ["Персонажи", "Локации", "Образы"];
const groups = [
  [1, 3],
  [2, 5, 8],
  [7, 4, 6],
];
const kinds = ["video", "image", "voice"];
const labels = ["Видео", "Изображение", "Диалоги"];
const num = (n: number) => String(n).padStart(2, "0");
const main = (s: Shot) => s.Takes.find((t) => t.ID === s.Selected);
const file = (t: Take) => "/api/file/" + t.ID;
const cover = (t?: Take) =>
  t && !t.File.endsWith("mp3") ? "/api/sample/" + t.File[0] : "";
async function api(
  url: string,
  body?: object,
  key?: string,
): Promise<ResponseData> {
  const res = await fetch("/api/" + url, {
    cache: "no-store",
    ...(body && {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Frameflow": "demo",
        "Idempotency-Key": key || crypto.randomUUID(),
      },
      body: JSON.stringify(body),
    }),
  });
  if (!res.ok)
    throw Error(res.status < 500 ? await res.text() : "Сервер недоступен");
  return res.json();
}
export default function Page() {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  );
}
function App() {
  const q = useQuery({
    queryKey: ["studio"],
    queryFn: () => api("state"),
    refetchInterval: (q) => (q.state.data?.State.Reserved ? 800 : false),
    retry: 1,
  });
  if (!q.data)
    return (
      <div className="empty">
        {q.isError ? (
          <button onClick={() => q.refetch()}>Нет связи. Повторить</button>
        ) : (
          <LoaderCircle className="spin" />
        )}
      </div>
    );
  return <Studio key={q.data.User} data={q.data} />;
}
function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="row spread">
          <h2>{title}</h2>
          <button aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
function Preview({ take }: { take?: Take }) {
  const v = useRef<HTMLVideoElement>(null);
  const [playing, set] = useState(false),
    [time, seek] = useState(0);
  if (!take)
    return (
      <div className="placeholder">
        <Clapperboard size={42} />
        Опишите первый кадр ниже
      </div>
    );
  if (take.File.endsWith("jpg"))
    return <img className="media" src={file(take)} alt="Изображение кадра" />;
  if (take.File.endsWith("mp3"))
    return (
      <div className="placeholder">
        <AudioLines size={42} />
        Тестовая реплика · Милена
        <audio controls src={file(take)} />
      </div>
    );
  const toggle = () => (playing ? v.current?.pause() : v.current?.play());
  return (
    <>
      <video
        className={"media " + take.Input.Format}
        playsInline
        ref={v}
        src={file(take)}
        onClick={toggle}
        onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
        onPlay={() => set(true)}
        onPause={() => set(false)}
      />
      {!playing && (
        <button className="play" aria-label="Воспроизвести" onClick={toggle}>
          <Play fill="white" size={23} />
        </button>
      )}
      <div className="controls row">
        <button onClick={toggle} aria-label={playing ? "Пауза" : "Смотреть"}>
          {playing ? <Pause fill="white" /> : <Play fill="white" />}
        </button>
        <span>
          0:{num(Math.floor(time))} <small>/ 0:05</small>
        </span>
        <input
          aria-label="Позиция видео"
          type="range"
          min={0}
          max={5}
          step={0.01}
          value={time}
          onChange={(e) => {
            if (v.current) v.current.currentTime = +e.target.value;
          }}
        />
        <button
          aria-label="На весь экран"
          onClick={() => {
            if (v.current) {
              v.current.controls = true;
              v.current.requestFullscreen();
              document.addEventListener("fullscreenchange", () => {
                if (v.current && !document.fullscreenElement)
                  v.current.controls = false;
              });
            }
          }}
        >
          <Maximize />
        </button>
      </div>
    </>
  );
}
function Studio({ data }: { data: ResponseData }) {
  const cache = useQueryClient(),
    s = data.State,
    projects = s.Projects;
  const suffix = "frameflow:" + data.User;
  const [loc, setLoc] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem(suffix) || "[]"),
  );
  const [modal, open] = useState(""),
    [nav, show] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [tab, library] = useState(0);
  const [view, watch] = useState(""),
    [drafts, save] = useState<Record<string, Input>>({});
  const p = projects.find((x) => x.ID === loc[0]) || projects[0],
    e = p?.Episodes.find((x) => x.ID === loc[1]) || p?.Episodes[0];
  const h =
    e?.Shots.find((x) => x.ID === loc[2]) ||
    e?.Shots[
      p === projects[0] && e === p.Episodes[0] && e.Shots.length >= 7 ? 2 : 0
    ];
  const number = e?.Shots.indexOf(h) + 1,
    latest = h?.Takes.at(-1),
    pending = !!latest?.Due;
  const t =
    h?.Takes.find((x) => x.ID === view && !x.Due && !x.Failed) ||
    (h && main(h));
  const draftKey = suffix + ":" + h?.ID;
  const v: Input = drafts[draftKey] ||
    JSON.parse(localStorage.getItem(draftKey) || "null") ||
    t?.Input || { Model: "cinema", Prompt: "", Format: "wide", Refs: [] };
  const model = data.Models.find((x) => x.ID === v.Model) || data.Models[0];
  const set = (change: Partial<Input>) => {
    const a = { ...v, ...change };
    localStorage.setItem(draftKey, JSON.stringify(a));
    save({ ...drafts, [draftKey]: a });
  };
  const go = (ids: string[]) => {
    localStorage.setItem(suffix, JSON.stringify(ids));
    setLoc(ids);
    watch("");
    open("");
    show(false);
  };
  const close = () => {
    open("");
    fail("");
  };
  useEffect(() => {
    document
      .querySelector(".strip .active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [h?.ID]);
  async function send(
    Action: string,
    params: object,
    done?: (id: string) => void,
  ) {
    if (busy) return;
    wait(true);
    fail("");
    const command = { Action, ...params },
      store =
        suffix +
        ":pending:" +
        (Action === "login" ? "login" : JSON.stringify(command)),
      key = sessionStorage.getItem(store) || crypto.randomUUID();
    sessionStorage.setItem(store, key);
    try {
      const result = await api(
        Action === "login" ? "login" : "command",
        command,
        key,
      );
      sessionStorage.removeItem(store);
      await cache.cancelQueries({ queryKey: ["studio"] });
      cache.setQueryData(["studio"], result);
      close();
      done?.(result.ID);
    } catch (err) {
      fail(err instanceof Error ? err.message : "Ошибка связи");
    } finally {
      wait(false);
    }
  }
  const chooseRef = (n: number) =>
    set({
      Refs: v.Refs.includes(n) ? v.Refs.filter((i) => i !== n) : [...v.Refs, n],
    });
  const add = (a: string) => {
    show(false);
    open(a);
  };
  const message = error && (
    <div role="alert" className="error">
      {error}
      <button onClick={() => fail("")}>
        <X />
      </button>
    </div>
  );
  return (
    <div className="workspace">
      {nav && (
        <button
          className="shade"
          aria-label="Скрыть меню"
          onClick={() => show(false)}
        />
      )}
      <aside className={nav ? "visible" : ""}>
        <div className="brand">
          <svg width="35" height="32" viewBox="0 0 36 32" fill="currentColor">
            <path d="M1 29 11 3h24l-3 7H16L9 29zm12 0 6-15h12l-3 7h-5l-3 8z" />
          </svg>
          Frameflow
        </div>
        <button className="project" onClick={() => add("projects")}>
          <span className="projectIcon">
            <Clapperboard />
          </span>
          <b>{p?.Name || "Мои сериалы"}</b>
          <ChevronDown />
        </button>
        {p && (
          <>
            <div className="heading">
              Серии
              <button aria-label="Новая серия" onClick={() => add("episode")}>
                <Plus />
              </button>
            </div>
            <div className="episodes">
              {p.Episodes.map((x) => (
                <button
                  key={x.ID}
                  className={"episode " + (e === x ? "active" : "")}
                  onClick={() => go([p.ID, x.ID, x.Shots[0].ID])}
                >
                  {cover(main(x.Shots[0])) ? (
                    <img alt="" src={cover(main(x.Shots[0]))} />
                  ) : (
                    <Film />
                  )}
                  <span>{x.Name}</span>
                  <small>{x.Shots.length}</small>
                </button>
              ))}
            </div>
            <div className="heading">Материалы</div>
            {tabs.map((name, i) => {
              const Icon = [Users, MapPin, Shirt][i];
              return (
                <button
                  key={i}
                  className="side"
                  onClick={() => {
                    library(i);
                    add("library");
                  }}
                >
                  <Icon />
                  {name}
                  <small>{groups[i].length}</small>
                </button>
              );
            })}
          </>
        )}
        <div className="bottom">
          <button className="side" onClick={() => add("help")}>
            <CircleHelp />
            Как это работает
          </button>
          <button className="side" onClick={() => add("projects")}>
            <FolderOpen />
            Мои сериалы
          </button>
        </div>
      </aside>
      <main>
        <header>
          <button
            className="mobile"
            onClick={() => show(true)}
            aria-label="Меню"
          >
            <Menu />
          </button>
          <div className="crumb">
            <Clapperboard />
            {e?.Name || "Мои сериалы"}
          </div>
          {h && (
            <>
              <ChevronRight />
              <b>Кадр {num(number)}</b>
            </>
          )}
          <div className="right">
            <button className="demo" onClick={() => open("help")}>
              Демо
            </button>
            <button className="balance" onClick={() => open("wallet")}>
              <Coins />
              {s.Available.toLocaleString("ru-RU")}
              <Plus />
            </button>
            <button
              className="avatar"
              aria-label="Профиль"
              onClick={() => open("login")}
            >
              {data.User[0].toUpperCase()}
            </button>
          </div>
        </header>
        {!modal && message}
        {!p ? (
          <div className="empty">
            <h2>Ваш первый сериал</h2>
            <button className="primary" onClick={() => open("project")}>
              <Plus />
              Создать сериал
            </button>
          </div>
        ) : (
          <div className="canvas">
            <div className="hero">
              <Preview key={t?.ID || h.ID} take={t} />
              <div className="overlay">
                <button onClick={() => open("takes")}>
                  <Layers />
                  {t ? "Дубль " + num(h.Takes.indexOf(t) + 1) : "Дубли"}
                  <ChevronDown />
                </button>
                {t && (
                  <a href={file(t) + "?download"} download>
                    <Download />
                    Скачать
                  </a>
                )}
              </div>
              {pending && (
                <div className="status">
                  <LoaderCircle className="spin" />
                  Создаём тестовый дубль…
                </div>
              )}
              {latest?.Failed && (
                <div className="status">
                  Ошибка генерации. Резерв возвращён.
                </div>
              )}
            </div>
            <div className="strip">
              {e.Shots.map((x, i) => (
                <button
                  key={x.ID}
                  className={x === h ? "active" : ""}
                  onClick={() => go([p.ID, e.ID, x.ID])}
                  aria-label={"Кадр " + (i + 1)}
                >
                  {cover(main(x)) ? (
                    <img src={cover(main(x))} alt="" />
                  ) : (
                    <Clapperboard />
                  )}
                  <span>{num(i + 1)}</span>
                  {!!x.Takes.at(-1)?.Due && <LoaderCircle className="spin" />}
                </button>
              ))}
              <button
                className="add"
                disabled={busy}
                aria-label="Добавить кадр"
                onClick={() =>
                  send("shot", { Parent: e.ID }, (id) => go([p.ID, e.ID, id]))
                }
              >
                <Plus size={24} />
              </button>
            </div>
            <div className="composer">
              <div className="row spread">
                <div className="row modes">
                  {labels.map((l, i) => {
                    const Icon = [Video, Picture, Mic][i];
                    return (
                      <button
                        key={i}
                        className={model.Kind === kinds[i] ? "current" : ""}
                        onClick={() =>
                          set({
                            Model: data.Models.find((x) => x.Kind === kinds[i])!
                              .ID,
                            Format: "wide",
                          })
                        }
                      >
                        <Icon />
                        {l}
                      </button>
                    );
                  })}
                </div>
                <button
                  title="История дублей"
                  aria-label="История дублей"
                  onClick={() => open("takes")}
                >
                  <History />
                </button>
              </div>
              <div className="inputrow">
                {model.Kind !== "voice" &&
                  v.Refs.map((n) => (
                    <button
                      className="thumb"
                      key={n}
                      title={"Убрать: " + names[n]}
                      onClick={() => chooseRef(n)}
                    >
                      <img alt={names[n]} src={"/api/sample/" + n} />
                      <X size={12} />
                    </button>
                  ))}
                <textarea
                  value={v.Prompt}
                  maxLength={4000}
                  onChange={(x) => set({ Prompt: x.target.value })}
                  aria-label="Описание кадра"
                  placeholder={
                    model.Kind === "voice"
                      ? "Введите реплику персонажа…"
                      : "Опишите, что происходит в кадре…"
                  }
                />
              </div>
              <div className="actions row">
                <button onClick={() => open("models")}>
                  <Box className="lime" />
                  {model.Name}
                  <ChevronDown />
                </button>
                {model.Kind !== "voice" && (
                  <button onClick={() => open("library")}>
                    <Paperclip />
                    Материалы
                  </button>
                )}
                {model.Kind === "video" && (
                  <button onClick={() => open("format")}>
                    <RectangleHorizontal />
                    {v.Format === "wide" ? "16:9" : "9:16"} · 5 с<ChevronDown />
                  </button>
                )}
                <button
                  className="primary"
                  disabled={
                    !v.Prompt.trim() ||
                    pending ||
                    busy ||
                    s.Available < model.Price
                  }
                  onClick={() =>
                    send(
                      "run",
                      {
                        Parent: h.ID,
                        Input: {
                          ...v,
                          Refs: model.Kind === "voice" ? [] : v.Refs,
                        },
                      },
                      watch,
                    )
                  }
                >
                  <Sparkles />
                  {pending
                    ? "Генерация…"
                    : s.Available < model.Price
                      ? "Не хватает токенов"
                      : "Создать"}
                  <span>
                    <Coins />
                    {model.Price}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
      {modal && (
        <Modal
          close={close}
          title={
            (
              {
                projects: "Мои сериалы",
                project: "Новый сериал",
                episode: "Новая серия",
                library: "Материалы",
                models: "Выбор модели",
                format: "Формат видео",
                takes: "История дублей",
                wallet: "Баланс",
                login: "Тестовый профиль",
                help: "Как работает демо",
              } as Record<string, string>
            )[modal]
          }
        >
          {message}
          {modal === "projects" && (
            <>
              {projects.map((x) => (
                <button
                  className="option"
                  key={x.ID}
                  onClick={() => go([x.ID])}
                >
                  <Clapperboard />
                  {x.Name}
                  {x === p && <Check />}
                </button>
              ))}
              <button className="primary" onClick={() => open("project")}>
                <Plus />
                Создать сериал
              </button>
            </>
          )}
          {(modal === "project" || modal === "episode") && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const Name = new FormData(event.currentTarget).get("name");
                send(modal, { Name, Parent: p?.ID || "" }, (id) =>
                  go(modal === "project" ? [id] : [p.ID, id]),
                );
              }}
            >
              <input
                autoFocus
                name="name"
                aria-label="Название"
                required
                maxLength={100}
                placeholder="Введите название"
                defaultValue={
                  modal === "episode" ? "Серия " + (p.Episodes.length + 1) : ""
                }
              />
              <button disabled={busy} className="primary">
                Создать
              </button>
            </form>
          )}
          {modal === "models" && (
            <>
              <p>Тестовые модели · цена за один дубль</p>
              {data.Models.filter((m) => m.Kind === model.Kind).map((m) => (
                <button
                  className="option"
                  key={m.ID}
                  onClick={() => {
                    set({ Model: m.ID });
                    close();
                  }}
                >
                  <Box />
                  {m.Name}
                  <small>{m.Price} ток.</small>
                  {m.ID === v.Model && <Check />}
                </button>
              ))}
            </>
          )}
          {modal === "format" && (
            <>
              {["wide", "tall"].map((f, i) => (
                <button
                  key={f}
                  className="option"
                  onClick={() => {
                    set({ Format: f });
                    close();
                  }}
                >
                  <RectangleHorizontal />
                  {i ? "9:16 · Вертикальное" : "16:9 · Горизонтальное"}
                  {v.Format === f && <Check />}
                </button>
              ))}
              <p>Длительность тестового видео — 5 секунд.</p>
            </>
          )}
          {modal === "library" && (
            <>
              <div className="row modes">
                {tabs.map((l, i) => (
                  <button
                    key={i}
                    className={tab === i ? "current" : ""}
                    onClick={() => library(i)}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <div className="grid">
                {groups[tab].map((n) => (
                  <button
                    key={n}
                    className={v.Refs.includes(n) ? "active" : ""}
                    onClick={() => chooseRef(n)}
                  >
                    <img alt="" src={"/api/sample/" + n} />
                    {names[n]}
                    {v.Refs.includes(n) && <Check />}
                  </button>
                ))}
              </div>
              <p>
                Первый материал определяет пример результата в демо. Выбрано:{" "}
                {v.Refs.length}
              </p>
              <button className="primary" onClick={close}>
                Готово
              </button>
            </>
          )}
          {modal === "takes" && (
            <>
              {!h.Takes.length && <p>У кадра пока нет дублей.</p>}
              {h.Takes.map((x, i) => (
                <div key={x.ID} className="take">
                  <b>
                    Дубль {num(i + 1)} {h.Selected === x.ID ? "· Основной" : ""}
                  </b>
                  <p>{x.Input.Prompt}</p>
                  <small>
                    {data.Models.find((m) => m.ID === x.Input.Model)?.Name} ·{" "}
                    {x.Cost} ток.
                  </small>
                  {x.Due ? (
                    " В работе"
                  ) : x.Failed ? (
                    " Возврат"
                  ) : (
                    <div className="row">
                      <button
                        onClick={() => {
                          watch(x.ID);
                          close();
                        }}
                      >
                        Смотреть
                      </button>
                      <button
                        onClick={() => {
                          set(x.Input);
                          close();
                        }}
                      >
                        В черновик
                      </button>
                      {h.Selected !== x.ID && !x.File.endsWith("mp3") && (
                        <button
                          onClick={() =>
                            send("select", { Parent: h.ID, Take: x.ID }, () =>
                              watch(x.ID),
                            )
                          }
                        >
                          Сделать основным
                        </button>
                      )}
                      <a
                        aria-label="Скачать"
                        download
                        href={file(x) + "?download"}
                      >
                        <Download />
                      </a>
                    </div>
                  )}
                </div>
              )).reverse()}
            </>
          )}
          {modal === "wallet" && (
            <>
              <h2>
                {s.Available} доступно · {s.Reserved} в резерве
              </h2>
              <p>Тестовые токены. Реальные платежи отключены.</p>
              {s.Ledger.slice()
                .reverse()
                .map((x, i) => (
                  <div className="option" key={i}>
                    {x.Reason}
                    <small>
                      {x.Available} доступно · {x.Reserved} резерв
                    </small>
                  </div>
                ))}
            </>
          )}
          {modal === "login" && (
            <form
              onSubmit={(ev) => {
                ev.preventDefault();
                send(
                  "login",
                  Object.fromEntries(new FormData(ev.currentTarget)),
                );
              }}
            >
              <select name="Email" defaultValue={data.User}>
                {data.Users.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
              <input
                name="Code"
                required
                placeholder="Код из .env · DEMO_CODE"
              />
              <button className="primary">Войти</button>
            </form>
          )}
          {modal === "help" && (
            <>
              <p>
                Нажмите на название сериала, чтобы создать свой проект. Добавьте
                кадр, выберите материалы и опишите сцену. В истории дублей можно
                скачать любой вариант для монтажа в CapCut.
              </p>
              <p>
                Локальное демо сохраняет текст и показывает готовые образцы.
                Видео — статичный кадр на 5 секунд, голос — одна тестовая
                реплика. Внешние модели и оплата отключены.
              </p>
              <button className="primary" onClick={close}>
                Понятно
              </button>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
