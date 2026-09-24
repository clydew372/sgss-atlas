/**
 * Typed access to the SGSS Atlas HTTP API.
 *
 * Required response fields are checked at runtime so incompatible server
 * responses become errors the caller can handle.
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

/** Read the readiness body even on non-2xx responses, which describe database failures. */
export async function fetchReadiness(): Promise<Readiness> {
  const response = await fetch("/api/ready", { headers: { accept: "application/json" } });
  const body: unknown = await response.json();
  return {
    status: readString(body, "status"),
    database: readString(body, "database"),
  };
}
