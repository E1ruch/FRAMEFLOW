import { X } from "lucide-react";
import { Button } from "../ui";
import { names } from "../model/catalog";
import { useEditor } from "../model/workspace";
import styles from "./composer.module.css";

export function References() {
  const { draft: { Refs }, toggleReference } = useEditor();
  if (!Refs.length) return null;
  return (
    <div className={styles.references}>
      {Refs.map(n=><Button key={n} className={styles.thumb} aria-label={"Убрать материал "+names[n]} title={names[n]} onClick={()=>toggleReference(n)}>
        <img src={"/api/sample/"+n} alt=""/><span>{names[n]}</span><X size={12}/>
      </Button>)}
    </div>
  );
}
