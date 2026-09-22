/**
 * Typed access to the SGSS Atlas HTTP API.
 *
 * Every response is narrowed from `unknown` rather than asserted, so a change
 * on the server surfaces as a handled error instead of a runtime type lie.
 */

/** Identity of the service that answered. */
export interface ServiceVersion {
  readonly version: string;
  readonly commit: string;
}

/** Result of the readiness probe. */
export interface Readiness {
  readonly status: string;
  readonly database: string;
}

/** Failure raised when the API cannot be read as expected. */
export class ApiError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

/** Read a required string field from an unknown object. */
function readString(source: unknown, key: string): string {
  if (typeof source !== "object" || source === null) {
    throw new ApiError(`expected an object, received ${typeof source}`);
  }
  const value = (source as Record<string, unknown>)[key];
  if (typeof value !== "string") {
    throw new ApiError(`field ${key} is not a string`);
  }
  return value;
}

/** Fetch JSON, failing on a non-2xx status. */
async function fetchJson(path: string): Promise<unknown> {
  const response = await fetch(path, { headers: { accept: "application/json" } });
  if (!response.ok) {
    throw new ApiError(`${path} answered ${String(response.status)}`);
  }
  return await response.json();
}

/** Read the running service's version and the commit it was built from. */
export async function fetchVersion(): Promise<ServiceVersion> {
  const body = await fetchJson("/api/version");
  return {
    version: readString(body, "version"),
    commit: readString(body, "commit"),
  };
}

/** Read readiness, which reports a degraded database as a non-2xx status. */
export async function fetchReadiness(): Promise<Readiness> {
  const response = await fetch("/api/ready", { headers: { accept: "application/json" } });
  const body: unknown = await response.json();
  return {
    status: readString(body, "status"),
    database: readString(body, "database"),
  };
}
