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

/** Plain sentences for the upload errors a seller can actually run into. */
const uploadMessages: Record<string, string> = {
  "storage/unauthorized": "Your photos couldn’t be uploaded. Sign in again with UC Davis Google, then use JPG or PNG photos under 5 MB.",
  "storage/unauthenticated": "Your sign-in has expired. Sign in again, then save your listing.",
  "storage/quota-exceeded": "Photo storage is full right now. Try again later, or ask the site admin.",
  "storage/retry-limit-exceeded": "The upload took too long. Check your internet connection and try again.",
  "storage/canceled": "The photo upload was stopped. Save again to retry.",
  "storage/invalid-checksum": "A photo didn’t upload completely. Check your internet connection and try again.",
  "storage/server-file-wrong-size": "A photo didn’t upload completely. Check your internet connection and try again.",
};
export const UPLOAD_OFFLINE = "You seem to be offline. Check your internet connection and try again.";

/** The friendly sentence for a Storage upload error, or null if it isn't one we know. */
export function storageErrorMessage(error: unknown): string | null {
  if (isMissingBucketError(error)) return STORAGE_NOT_SET_UP;
  const code = typeof (error as { code?: unknown } | null)?.code === "string" ? (error as { code: string }).code : "";
  if (uploadMessages[code]) return uploadMessages[code];
  if (code === "storage/unknown" && typeof navigator !== "undefined" && navigator.onLine === false) return UPLOAD_OFFLINE;
  return null;
}

/** Replaces a known Storage error with a plain-language Error; anything else passes through unchanged. */
export function friendlyStorageError(error: unknown): unknown {
  const message = storageErrorMessage(error);
  return message ? new Error(message) : error;
}
