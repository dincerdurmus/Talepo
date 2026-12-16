"use client";

import { MoreHorizontal } from "lucide-react";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";

import { PanelCollisionPopover } from "@/components/panel/PanelCollisionPopover";

export function RequestDetailMenu({ children, hasMedia }: { children: ReactNode; hasMedia: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = useCallback(() => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <button
        type="button"
        ref={trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label="Talep işlemleri"
        onClick={() => setOpen((value) => !value)}
      >
        <MoreHorizontal size={22} aria-hidden />
      </button>
      <PanelCollisionPopover
        role="dialog"
        id={id}
        open={open}
        triggerRef={trigger}
        onClose={close}
        className="owner-request-menu"
      >
        {hasMedia && <a href="#talep-gorselleri" onClick={close}>Talep görselleri</a>}
        <a href="#talep-sorun" onClick={close}>Sorun bildir</a>
        {children}
      </PanelCollisionPopover>
    </>
  );
}
