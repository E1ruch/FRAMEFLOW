import layout from "./layout.module.css";
import styles from "./Modal.module.css";
import { Button } from "./Button";
import { cx } from "./cx";
import { useRef, useLayoutEffect, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={styles.modal}
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className={cx(layout.row, layout.spread)}>
          <h2>{title}</h2>
          <Button aria-label="Закрыть" onClick={close}>
            <X />
          </Button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
