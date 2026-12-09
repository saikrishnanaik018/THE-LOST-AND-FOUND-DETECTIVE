import { useEffect, useState } from 'react';

/**
 * Pure debounce controller for scheduling and cancelling delayed callbacks.
 */
export function createDebouncedScheduler(delayMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;

  return {
    schedule(fn: () => void): void {
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        fn();
      }, delayMs);
    },
    cancel(): void {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}

/**
 * React hook returning a debounced version of `value` after `delayMs` of inactivity.
 */
export function useDebouncedValue<T>(value: T, delayMs = 200): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
