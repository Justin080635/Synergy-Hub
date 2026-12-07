import { useEffect, useState } from 'react';

/**
 * Debounces a rapidly changing value (e.g., search query) to avoid redundant filtering work
 * during typing on mid-range mobile devices.
 */
export function useDebouncedValue<T>(value: T, delayMs = 180): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs, value]);

  return debounced;
}
