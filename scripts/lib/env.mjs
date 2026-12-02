// Pure helpers shared by scripts/check-env.mjs, scripts/seed-local.mjs and scripts/dev-local.mjs.
// They work on NAMES; nothing here prints or logs a value.

/** Required for connected mode (all five must be set to leave preview). */
export const CLIENT = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
];
/** Server-only service account used by /api/preferences (Discover learning). */
export const SERVER = ["FIREBASE_ADMIN_CLIENT_EMAIL", "FIREBASE_ADMIN_PRIVATE_KEY"];
/** Public Google OAuth client ID for "Continue with UC Davis Google" (not a secret). Without it only the emulator test sign-in works. */
export const GOOGLE = ["NEXT_PUBLIC_GOOGLE_CLIENT_ID"];
/** Only required when pointing the browser/route at local emulators. */
export const EMULATOR = ["FIREBASE_AUTH_EMULATOR_HOST", "FIRESTORE_EMULATOR_HOST"];

/** Local emulator project. The `demo-` prefix makes the Firebase CLI refuse to touch any real project. */
export const DEMO_PROJECT = "demo-aggie-furniture-plus";

/**
 * Parse a dotenv file into { NAME: value } for names with a non-empty value.
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseEnvFile(text) {
  /** @type {Record<string, string>} */
  const result = {};
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && match[2].trim()) result[match[1]] = match[2].trim();
  }
  return result;
}

/** Names from `names` that have no non-empty value in `env`, in the given order. */
export function missingNames(names, env) {
  return names.filter(name => !(typeof env?.[name] === "string" && env[name].trim().length > 0));
}

/**
 * Why seeding must not run against `env`, or null when it's safe: the Firestore emulator must be set
 * and the project id must start with `demo-` (so a real project such as aggie-furniture-plus is never written).
 */
export function seedTargetError(env) {
  if (!env?.FIRESTORE_EMULATOR_HOST) return "FIRESTORE_EMULATOR_HOST is not set. Seeding only runs against the local Firestore emulator.";
  const projectId = env.SEED_PROJECT_ID || env.GCLOUD_PROJECT || env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || DEMO_PROJECT;
  if (!projectId.startsWith("demo-")) return `Project "${projectId}" is not a demo- project. Seeding never writes to a real Firebase project.`;
  return null;
}
/** The project id seeding will use (only meaningful when seedTargetError returns null). */
export function seedProjectId(env) {
  return env?.SEED_PROJECT_ID || env?.GCLOUD_PROJECT || env?.NEXT_PUBLIC_FIREBASE_PROJECT_ID || DEMO_PROJECT;
}

/** Ports in firebase.json. */
export const EMULATOR_PORTS = { auth: 9099, firestore: 8080, storage: 9199 };

/**
 * Environment for `next dev` against the local emulators. Every name found in .env.local is blanked first:
 * Next never overrides a variable that's already defined in process.env, and it drops empty ones, so the
 * real values in .env.local are ignored without reading or printing them.
 */
export function localDevEnv(baseEnv, envLocalNames = []) {
  const env = { ...baseEnv };
  for (const name of envLocalNames) env[name] = "";
  const host = "127.0.0.1";
  return {
    ...env,
    NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${DEMO_PROJECT}.firebaseapp.com`,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: DEMO_PROJECT,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${DEMO_PROJECT}.appspot.com`,
    NEXT_PUBLIC_FIREBASE_APP_ID: "1:000000000000:web:0000000000000000000000",
    NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true",
    FIREBASE_AUTH_EMULATOR_HOST: `${host}:${EMULATOR_PORTS.auth}`,
    FIRESTORE_EMULATOR_HOST: `${host}:${EMULATOR_PORTS.firestore}`,
    FIREBASE_STORAGE_EMULATOR_HOST: `${host}:${EMULATOR_PORTS.storage}`,
    GCLOUD_PROJECT: DEMO_PROJECT,
    FIREBASE_ADMIN_CLIENT_EMAIL: "",
    FIREBASE_ADMIN_PRIVATE_KEY: "",
  };
}
