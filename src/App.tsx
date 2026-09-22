import { useEffect, useState } from "react";

import { ApiError, fetchReadiness, fetchVersion, type Readiness, type ServiceVersion } from "./api";

/** What the status panel currently knows. */
type StatusState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly version: ServiceVersion; readonly readiness: Readiness }
  | { readonly kind: "failed"; readonly message: string };

/** Render the service status panel. */
export function App(): React.JSX.Element {
  const [state, setState] = useState<StatusState>({ kind: "loading" });

  useEffect(() => {
    let active = true;

    const load = async (): Promise<void> => {
      try {
        const [version, readiness] = await Promise.all([fetchVersion(), fetchReadiness()]);
        if (active) {
          setState({ kind: "ready", version, readiness });
        }
      } catch (error) {
        const message = error instanceof ApiError ? error.message : "unexpected failure";
        if (active) {
          setState({ kind: "failed", message });
        }
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main>
      <h1>SGSS Atlas</h1>
      <p>Interactive map for Pokémon Sacred Gold and Storm Silver.</p>
      <section aria-live="polite">
        <h2>Service status</h2>
        {state.kind === "loading" && <p>Checking…</p>}
        {state.kind === "failed" && <p role="alert">Unavailable: {state.message}</p>}
        {state.kind === "ready" && (
          <dl>
            <dt>Version</dt>
            <dd>{state.version.version}</dd>
            <dt>Commit</dt>
            <dd>{state.version.commit}</dd>
            <dt>Status</dt>
            <dd>{state.readiness.status}</dd>
            <dt>Database</dt>
            <dd>{state.readiness.database}</dd>
          </dl>
        )}
      </section>
    </main>
  );
}
