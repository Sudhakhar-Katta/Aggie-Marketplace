/** Shown instead of a raw Firebase error when the project has no Storage bucket yet. */
export const STORAGE_NOT_SET_UP = "Photo uploads aren't set up yet. Ask the site admin to enable Firebase Storage.";

const missingBucketCodes = new Set(["storage/bucket-not-found", "storage/project-not-found", "storage/no-default-bucket"]);

/**
 * True when an upload failed because the Storage bucket doesn't exist (as opposed to a rules denial,
 * a bad file or a network problem). Firebase reports a missing bucket either with a dedicated code or as
 * `storage/unknown` carrying a 404 from the server.
 */
export function isMissingBucketError(error: unknown): boolean {
  const e = (error ?? {}) as { code?: unknown; status_?: unknown; status?: unknown; customData?: { serverResponse?: unknown }; message?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  if (missingBucketCodes.has(code)) return true;
  if (code !== "storage/unknown") return false;
  const status = Number(e.status_ ?? e.status);
  const response = typeof e.customData?.serverResponse === "string" ? e.customData.serverResponse : "";
  return status === 404 || /"code"\s*:\s*404|bucket.*(not exist|not found)|not found/i.test(response);
}

/** Friendly replacement for a missing-bucket error; any other error passes through unchanged. */
export function storageSetupError(error: unknown): unknown {
  return isMissingBucketError(error) ? new Error(STORAGE_NOT_SET_UP) : error;
}
