import { useEffect, useId, useState } from "react";
import { References } from "./References";
import { Prompt } from "./Prompt";
import styles from "./composer.module.css";
import { Button, Card } from "../ui";
import { ChevronDown, Camera, RectangleHorizontal, LibraryBig, ArrowUp, Box } from "lucide-react";
import { useWorkspace, useEditor } from "../model/workspace";
import { PopoverMenu, type MenuOption } from "./PopoverMenu";
import { moves } from "../dialogs/Camera";

type MenuKind = "camera" | "format" | "model";
export function Composer({ onRun }: { onRun: () => void }) {
  const { model, draft, updateDraft } = useEditor();
  const {
    navigation: { open, pending, shot, setViewedTake, modal },
    commands: { busy, send },
    data: { State: state, Models: models },
  } = useWorkspace();
  const [menu,setMenu] = useState<{kind:MenuKind;anchor:HTMLButtonElement}>();
  const menuId = useId();
  const closeMenu = (restoreFocus: boolean) => {
    const anchor=menu?.anchor;
    setMenu(undefined);
    if(restoreFocus) requestAnimationFrame(()=>anchor?.focus({preventScroll:true}));
  };
  useEffect(()=>{setMenu(undefined);},[shot.ID,model.Kind,modal]);
  const toggleMenu = (kind:MenuKind,anchor:HTMLButtonElement) => {
    setMenu(current=>current?.kind===kind ? undefined : {kind,anchor});
  };
  const buttonMenuProps = (kind:MenuKind) => ({
    "aria-haspopup":"menu" as const,
    "aria-expanded":menu?.kind===kind,
    "aria-controls":menu?.kind===kind ? menuId : undefined,
    onClick:(e:React.MouseEvent<HTMLButtonElement>)=>toggleMenu(kind,e.currentTarget),
    onKeyDown:(e:React.KeyboardEvent<HTMLButtonElement>)=>{
      if(e.key==="ArrowUp"||e.key==="ArrowDown") {e.preventDefault();setMenu({kind,anchor:e.currentTarget});}
      else if(e.key==="Escape"&&menu?.kind===kind){e.preventDefault();closeMenu(true);}
    },
  });
  const cameraOptions:MenuOption[]=moves.map(({label,text,icon:Icon})=>{
    const next=draft.Prompt+(draft.Prompt?"\n":"")+text;
    return {id:label,label,icon:<Icon size={16}/>,disabled:next.length>4000,choose:()=>updateDraft({Prompt:next})};
  });
  const formatOptions:MenuOption[]=["wide","tall"].map((format,i)=>({
    id:format,label:i?"9:16 · Вертикальное":"16:9 · Горизонтальное",
    icon:<RectangleHorizontal size={16} style={i?{transform:"rotate(90deg)"}:undefined}/>,
    checked:draft.Format===format,choose:()=>updateDraft({Format:format}),
  }));
  const modelOptions:MenuOption[]=models.filter(x=>x.Kind===model.Kind).map(x=>({
    id:x.ID,label:x.Name,icon:<Box size={16}/>,detail:x.Price+" ток.",checked:model.ID===x.ID,
    choose:()=>updateDraft({Model:x.ID}),
  }));
  const choices=menu?.kind==="camera"?cameraOptions:menu?.kind==="format"?formatOptions:modelOptions;
  const disabled = !draft.Prompt.trim() || pending || busy || state.Available < model.Price;
  const run = () => {
    if (disabled) return;
    closeMenu(false);onRun();
    void send({Action:"run",Parent:shot.ID,Input:{...draft,Refs:model.Kind==="voice"?[]:draft.Refs}},setViewedTake);
  };
  return (
    <Card role="region" aria-label="Создание кадра" className={styles.composer} onKeyDown={(event) => {
      if(event.defaultPrevented || event.nativeEvent.isComposing || event.repeat || !(event.ctrlKey || event.metaKey) ||
        event.key!=="Enter" || !(event.target instanceof HTMLTextAreaElement)) return;
      event.preventDefault();run();
    }}>
      {model.Kind!=="voice" && draft.Refs.length>0 && <References />}
      <Prompt key={shot.ID+model.Kind}/>
      <div className={styles.actions}>
        {model.Kind!=="voice" && <Button className={styles.control} aria-label="Библиотека материалов" onClick={()=>open("library")}><LibraryBig size={16}/> <span>Материалы{draft.Refs.length ? " · "+draft.Refs.length : ""}</span></Button>}
        {model.Kind==="video" && <Button className={styles.control} {...buttonMenuProps("camera")}><Camera size={16}/> <span>Камера</span></Button>}
        {model.Kind==="video" && <Button className={styles.control} {...buttonMenuProps("format")}><RectangleHorizontal size={16}/> <span>{draft.Format==="wide"?"16:9":"9:16"} · 5 с</span><ChevronDown size={12}/></Button>}
        <Button className={styles.control} aria-label={model.Name} {...buttonMenuProps("model")}><span>{model.Name}</span> <ChevronDown size={12}/></Button>
        <Button className={styles.submit} disabled={disabled} title="Ctrl+Enter / Cmd+Enter" onClick={run}>
          <span>{pending?"Создаём…":state.Available<model.Price?"Лимит":"Создать"}</span><small>{model.Price}</small><ArrowUp size={16}/>
        </Button>
      </div>
      {menu && <PopoverMenu key={menu.kind} anchor={menu.anchor} id={menuId}
        label={menu.kind==="camera"?"Движение камеры":menu.kind==="format"?"Формат видео":"Модель"}
        note={menu.kind==="camera"?"Добавляет подсказку к описанию. В демо видео статично.":menu.kind==="format"?"Тестовое видео · 5 секунд":"Тестовая цена за дубль"}
        options={choices} onClose={closeMenu}/>}
    </Card>
  );
}
