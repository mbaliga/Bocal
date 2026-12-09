"use client";
import { useEffect, useRef } from "react";

/**
 * Keeps a view that owns its own state in step with a segment the phone dock
 * chose. `seat` is the value the dock's second level holds (undefined when the
 * view is used without it); `current` is what the view is showing now. A new `seat`
 * is applied through `apply` only when it differs from `current`; a change
 * the view makes by itself (its own buttons) is reported through `report`.
 * Nothing is reported on mount, so a stored seat is not overwritten by the
 * view's default before it has loaded.
 */
export function useSeatSync<T>(seat: T | undefined, current: T, apply: (next: T) => void, report?: (next: T) => void) {
  const currentRef = useRef(current);
  const applyRef = useRef(apply);
  const reportRef = useRef(report);
  const lastReported = useRef(current);
  useEffect(() => {
    currentRef.current = current;
    applyRef.current = apply;
    reportRef.current = report;
  });
  useEffect(() => {
    if (seat !== undefined && seat !== currentRef.current) applyRef.current(seat);
  }, [seat]);
  useEffect(() => {
    if (lastReported.current === current) return;
    lastReported.current = current;
    reportRef.current?.(current);
  }, [current]);
}
