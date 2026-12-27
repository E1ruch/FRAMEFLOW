import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { Button, cx } from "../ui";
import styles from "./popover.module.css";

export type MenuOption = {
  id: string;
  label: string;
  icon?: ReactNode;
  detail?: ReactNode;
  accessibleLabel?: string;
  checked?: boolean;
  disabled?: boolean;
  choose: () => void;
};

export function PopoverMenu({
  anchor, id, label, options, note, onClose,
}: {
  anchor: HTMLButtonElement;
  id: string;
  label: string;
  options: MenuOption[];
  note?: string;
  onClose: (restoreFocus: boolean) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const items = () => Array.from(panel.current?.querySelectorAll<HTMLButtonElement>("[data-menu-item]:not(:disabled)") || []);
  const focusItem = (el?: HTMLButtonElement) => {
    el?.focus({preventScroll:true});
    el?.scrollIntoView({block:"nearest"});
  };

  useLayoutEffect(() => {
    const menu = panel.current!;
    const place = () => {
      if (!anchor.isConnected) { onClose(false); return; }
      const r = anchor.getBoundingClientRect();
      const visual = window.visualViewport;
      const left = visual?.offsetLeft || 0, top = visual?.offsetTop || 0;
      const width = visual?.width || document.documentElement.clientWidth;
      const height = visual?.height || window.innerHeight;
      const gap = 7, edge = 8;
      const w = Math.min(256, Math.max(100, width - edge*2));
      const above = Math.max(0, r.top - top - gap - edge);
      const below = Math.max(0, top + height - r.bottom - gap - edge);
      const useAbove = above >= 100 || above >= below;
      menu.style.width = w + "px";
      menu.style.maxHeight = Math.max(0, useAbove ? above : below) + "px";
      menu.style.left = Math.max(left+edge, Math.min(r.left, left+width-w-edge)) + "px";
      menu.style.top = (useAbove ? r.top-gap-menu.offsetHeight : r.bottom+gap) + "px";
    };
    place();
    const available = items();
    focusItem(available.find(el => el.getAttribute("aria-checked")==="true") || available[0]);
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !menu.contains(e.target) && !anchor.contains(e.target)) onClose(false);
    };
    const focusOutside = (e: FocusEvent) => {
      if (e.target instanceof Node && !menu.contains(e.target) && !anchor.contains(e.target)) onClose(false);
    };
    document.addEventListener("pointerdown",outside,true);
    document.addEventListener("focusin",focusOutside,true);
    window.addEventListener("resize",place);
    window.addEventListener("scroll",place,true);
    window.visualViewport?.addEventListener("resize",place);
    window.visualViewport?.addEventListener("scroll",place);
    const resize = new ResizeObserver(place);
    resize.observe(anchor);
    return () => {
      document.removeEventListener("pointerdown",outside,true);
      document.removeEventListener("focusin",focusOutside,true);
      window.removeEventListener("resize",place);
      window.removeEventListener("scroll",place,true);
      window.visualViewport?.removeEventListener("resize",place);
      window.visualViewport?.removeEventListener("scroll",place);
      resize.disconnect();
    };
  // Anchor and menu ID change when switching controls, so focus is set only upon opening.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor,id]);

  return createPortal(
    <div
      className={styles.menu}
      ref={panel}
      id={id}
      role="menu"
      aria-labelledby={titleId}
      onKeyDown={event=>{
        if(event.key==="Escape") {event.preventDefault();event.stopPropagation();onClose(true);return;}
        if(event.key==="Tab") {
          // Restore the logical position in the composer, not the portal at the end of body.
          event.preventDefault();
          const focusables = Array.from(document.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex='0']")).filter(el=>!panel.current?.contains(el) && el.tabIndex>=0 && el.getClientRects().length>0 && !el.closest("[inert]"));
          const i=focusables.indexOf(anchor);
          const target=focusables[i+(event.shiftKey?-1:1)] || anchor;
          onClose(false);target.focus({preventScroll:true});return;
        }
        if(!["ArrowUp","ArrowDown","Home","End"].includes(event.key)) return;
        event.preventDefault();
        const available=items(), index=available.indexOf(document.activeElement as HTMLButtonElement);
        if(!available.length)return;
        const next=event.key==="Home"?0:event.key==="End"?available.length-1:
          (index+(event.key==="ArrowDown"?1:-1)+available.length)%available.length;
        focusItem(available[next]);
      }}
    >
      <div className={styles.heading} id={titleId}>{label}</div>
      {options.map(option=>(
        <Button
          className={cx(styles.option,option.checked && styles.selected)}
          data-menu-item
          role={option.checked === undefined ? "menuitem" : "menuitemradio"}
          aria-label={option.accessibleLabel}
          aria-checked={option.checked}
          key={option.id}
          disabled={option.disabled}
          tabIndex={-1}
          onClick={()=>{option.choose();onClose(true);}}
        >
          {option.icon}
          <span>{option.label}</span>
          {option.detail && <small>{option.detail}</small>}
          {option.checked && <Check size={15} aria-hidden="true"/>}
        </Button>
      ))}
      {note && <p className={styles.note}>{note}</p>}
    </div>,
    document.body,
  );
}
