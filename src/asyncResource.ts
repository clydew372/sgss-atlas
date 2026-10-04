import { useEffect, useRef, useState } from "react";

import { failureMessage } from "./pairedLoads";

/** Request lifecycle of one keyed resource. */
export type LoadState<T> =
  | { readonly kind: "idle" }
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly value: T }
  | { readonly kind: "failed"; readonly message: string };

/** Run `fetcher` whenever `key` changes; a result for a superseded key is discarded. */
export function useAsyncResource<T>(
  key: string | null,
  fetcher: () => Promise<T> | null,
): LoadState<T> {
  const [resource, setResource] = useState<{
    readonly key: string | null;
    readonly state: LoadState<T>;
  }>({ key: null, state: { kind: "idle" } });
  const requestRef = useRef(0);

  useEffect(() => {
    const request = requestRef.current + 1;
    requestRef.current = request;
    const promise = fetcher();
    if (promise === null) {
      setResource({ key, state: { kind: "idle" } });
    } else {
      setResource({ key, state: { kind: "loading" } });
      void promise
        .then((value) => {
          if (requestRef.current === request) {
            setResource({ key, state: { kind: "ready", value } });
          }
        })
        .catch((error: unknown) => {
          if (requestRef.current === request) {
            setResource({ key, state: { kind: "failed", message: failureMessage(error) } });
          }
        });
    }
    return () => {
      if (requestRef.current === request) requestRef.current += 1;
    };
  }, [fetcher, key]);

  if (key === null) return { kind: "idle" };
  return resource.key === key ? resource.state : { kind: "loading" };
}
