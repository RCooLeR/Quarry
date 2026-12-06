import { useEffect, useRef, useState } from "react";

/**
 * Command palette and Help open state, and focus return to the workbench
 * element that opened them.
 */
export function useModalFocus() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const paletteReturnFocusRef = useRef<HTMLElement | null>(null);
  const helpReturnFocusRef = useRef<HTMLElement | null>(null);

  const resolveModalInvoker = (): HTMLElement | null => {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement
      && active !== document.body
      && !active.closest('[role="dialog"][aria-modal="true"]')
    ) {
      return active;
    }
    // When one modal launches another, preserve the original workbench
    // invoker instead of recording an element that is about to be detached.
    if (paletteReturnFocusRef.current?.isConnected) return paletteReturnFocusRef.current;
    if (helpReturnFocusRef.current?.isConnected) return helpReturnFocusRef.current;
    return null;
  };

  const openCommandPalette = () => {
    paletteReturnFocusRef.current = resolveModalInvoker();
    setPaletteOpen(true);
  };
  const closeCommandPalette = () => setPaletteOpen(false);
  const openHelp = () => {
    helpReturnFocusRef.current = resolveModalInvoker();
    setHelpOpen(true);
  };
  const closeHelp = () => setHelpOpen(false);

  useEffect(() => {
    if (paletteOpen) return;
    const previous = paletteReturnFocusRef.current;
    if (!previous) return;
    paletteReturnFocusRef.current = null;
    const restore = () => {
      if (previous.isConnected && document.activeElement === document.body) {
        previous.focus({ preventScroll: true });
      }
    };
    restore();
    queueMicrotask(restore);
  }, [paletteOpen]);

  useEffect(() => {
    if (helpOpen) return;
    const previous = helpReturnFocusRef.current;
    if (!previous) return;
    helpReturnFocusRef.current = null;
    const restore = () => {
      if (previous.isConnected && document.activeElement === document.body) {
        previous.focus({ preventScroll: true });
      }
    };
    restore();
    queueMicrotask(restore);
  }, [helpOpen]);

  return {
    paletteOpen,
    helpOpen,
    paletteReturnFocusRef,
    helpReturnFocusRef,
    openCommandPalette,
    closeCommandPalette,
    openHelp,
    closeHelp,
  };
}
