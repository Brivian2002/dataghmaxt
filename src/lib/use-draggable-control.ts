"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";

type Point = { left: number; top: number };
type Drag = { pointerId: number; startX: number; startY: number; startLeft: number; startTop: number; moved: boolean };

export function useDraggableControl(storageKey: string, options: { bottom: number; right: number; size?: number }) {
  const size = options.size ?? 56;
  const [point, setPoint] = useState<Point | null>(null);
  const pointRef = useRef<Point | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const suppressClickRef = useRef(false);

  const clamp = useCallback((value: Point): Point => {
    if (typeof window === "undefined") return value;
    return {
      left: Math.max(8, Math.min(window.innerWidth - size - 8, value.left)),
      top: Math.max(8, Math.min(window.innerHeight - size - 8, value.top)),
    };
  }, [size]);

  const commit = useCallback((value: Point, persist: boolean) => {
    const bounded = clamp(value);
    pointRef.current = bounded;
    setPoint(bounded);
    if (persist && typeof window !== "undefined") {
      try { window.localStorage.setItem(storageKey, JSON.stringify(bounded)); } catch { /* storage may be unavailable */ }
    }
  }, [clamp, storageKey]);

  useEffect(() => {
    pointRef.current = null;
    setPoint(null);
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Point>;
        if (typeof saved.left === "number" && Number.isFinite(saved.left) && typeof saved.top === "number" && Number.isFinite(saved.top)) commit({ left: saved.left, top: saved.top }, false);
      }
    } catch { /* use the default CSS position */ }
    const onResize = () => {
      const current = pointRef.current;
      if (current) commit(current, true);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [commit, storageKey]);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startLeft: rect.left, startTop: rect.top, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    commit({ left: drag.startLeft + dx, top: drag.startTop + dy }, false);
  }, [commit]);

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved) {
      commit(pointRef.current ?? { left: drag.startLeft, top: drag.startTop }, true);
      suppressClickRef.current = true;
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    }
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }, [commit]);

  const onKeyDown = useCallback((event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!event.altKey) return;
    const delta = event.key === "ArrowUp" ? { x: 0, y: -16 } : event.key === "ArrowDown" ? { x: 0, y: 16 } : event.key === "ArrowLeft" ? { x: -16, y: 0 } : event.key === "ArrowRight" ? { x: 16, y: 0 } : null;
    if (!delta) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const current = pointRef.current ?? { left: rect.left, top: rect.top };
    commit({ left: current.left + delta.x, top: current.top + delta.y }, true);
  }, [commit]);

  const onClick = useCallback((event: ReactMouseEvent<HTMLButtonElement>) => {
    if (!suppressClickRef.current) return false;
    event.preventDefault();
    event.stopPropagation();
    suppressClickRef.current = false;
    return true;
  }, []);

  const style: CSSProperties | undefined = point ? { position: "fixed", left: point.left, top: point.top, zIndex: 61 } : undefined;
  const panelStyle = useCallback((panelWidth: number): CSSProperties | undefined => {
    if (!point || typeof window === "undefined") return undefined;
    const width = Math.max(160, Math.min(panelWidth, window.innerWidth - 24));
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, point.left + size - width));
    const above = Math.max(0, point.top - 12);
    const below = Math.max(0, window.innerHeight - point.top - size - 12);
    const placeAbove = above >= below;
    const available = placeAbove ? above : below;
    const maxHeight = Math.max(96, Math.min(704, available));
    return {
      position: "fixed",
      left,
      width,
      maxHeight,
      overflowY: "auto",
      zIndex: 80,
      ...(placeAbove ? { bottom: window.innerHeight - point.top + 12 } : { top: point.top + size + 12 }),
    };
  }, [point, size]);

  return { style, panelStyle, onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onKeyDown, onClick };
}
