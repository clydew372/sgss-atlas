import { useEffect, useState } from "react";

import { failureMessage } from "./pairedLoads";

export type LoadState<T> =
  | { readonly kind: "idle" }
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly value: T }
  | { readonly kind: "failed"; readonly message: string };

/** Run `load` each time it changes; a superseded load's result is discarded. */
export function useAsyncResource<T>(load: (() => Promise<T>) | null): LoadState<T> {
  const [settled, setSettled] = useState<{
    readonly load: () => Promise<T>;
    readonly state: LoadState<T>;
  } | null>(null);

  useEffect(() => {
    if (load === null) return undefined;
    let current = true;
    load().then(
      (value) => {
        if (current) setSettled({ load, state: { kind: "ready", value } });
      },
      (error: unknown) => {
        if (current)
          setSettled({ load, state: { kind: "failed", message: failureMessage(error) } });
      },
    );
    return () => {
      current = false;
    };
  }, [load]);

  if (load === null) return { kind: "idle" };
  return settled?.load === load ? settled.state : { kind: "loading" };
}
