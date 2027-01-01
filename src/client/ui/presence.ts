import { useEffect, useState } from "react";

/** How long a panel takes to go. The stylesheet's `m-leave` runs for the same time. */
export const LEAVE_MS = 120;

/**
 * Keeps what a panel shows for a moment after it is closed, so it can be
 * seen going. While `value` is null and the last one is still held,
 * `leaving` is true and the panel draws that last value.
 */
export function usePresence<T>(value: T | null, ms = LEAVE_MS): { value: T | null; leaving: boolean } {
  const [kept, setKept] = useState(value);
  if (value !== null && kept !== value) setKept(value);
  useEffect(() => {
    if (value !== null || kept === null) return;
    const timer = setTimeout(() => setKept(null), ms);
    return () => clearTimeout(timer);
  }, [value, kept, ms]);
  return { value: value ?? kept, leaving: value === null && kept !== null };
}
