"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";
import styles from "./SMDurcharbeitCampaignWorkspace.module.css";

export type SMDurcharbeitRowMenuItem = { key: string; label: string; onSelect: () => void; disabled?: boolean };

const MENU_WIDTH = 176;

/**
 * Row actions of the Durcharbeit market list behind one three-dot button. The menu is portaled to the body so the
 * scrollable market list never clips it, and it flips upward near the bottom of the viewport.
 */
export function SMDurcharbeitRowMenu({ label, items }: { label: string; items: SMDurcharbeitRowMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null), menuRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open) { setPosition(null); return; }
    const update = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect(), height = menuRef.current?.offsetHeight ?? items.length * 32 + 8;
      const upward = rect.bottom + height + 8 > window.innerHeight && rect.top - height - 4 > 8;
      setPosition({ top: upward ? rect.top - height - 4 : rect.bottom + 4, left: Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8)) });
    };
    update();
    window.addEventListener("scroll", update, true); window.addEventListener("resize", update);
    return () => { window.removeEventListener("scroll", update, true); window.removeEventListener("resize", update); };
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); triggerRef.current?.focus(); } };
    window.addEventListener("pointerdown", outside); window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("pointerdown", outside); window.removeEventListener("keydown", escape); };
  }, [open]);

  useEffect(() => {
    if (open && position) menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [open, position]);

  if (!items.length) return <span className={styles.rowMenuSpacer} aria-hidden />;

  const moveFocus = (step: number) => {
    const buttons = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    if (!buttons.length) return;
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(index + step + buttons.length) % buttons.length]!.focus();
  };

  return <>
    <button ref={triggerRef} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} data-open={open || undefined}
      className={styles.rowMenuTrigger} onClick={() => setOpen(current => !current)}>
      <MoreHorizontal size={14} aria-hidden />
    </button>
    {open && typeof document !== "undefined" ? createPortal(
      <div ref={menuRef} role="menu" aria-label={label} className={styles.rowMenu}
        style={{ top: position?.top ?? -9999, left: position?.left ?? -9999, width: MENU_WIDTH, visibility: position ? "visible" : "hidden" }}
        onKeyDown={event => {
          if (event.key === "ArrowDown") { event.preventDefault(); moveFocus(1); }
          if (event.key === "ArrowUp") { event.preventDefault(); moveFocus(-1); }
          if (event.key === "Tab") setOpen(false);
        }}>
        {items.map(item => <button key={item.key} type="button" role="menuitem" disabled={item.disabled} className={styles.rowMenuItem}
          onClick={() => { setOpen(false); item.onSelect(); }}>{item.label}</button>)}
      </div>,
      document.body,
    ) : null}
  </>;
}
