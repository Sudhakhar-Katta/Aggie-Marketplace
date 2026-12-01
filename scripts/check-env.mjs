// Reports which environment values are missing so you can see why the app is in local preview mode.
// Prints NAMES ONLY — never values — and never fails the shell.
import { readFileSync } from "node:fs";
import { CLIENT, EMAIL, EMULATOR, SERVER, missingNames, parseEnvFile } from "./lib/env.mjs";

// Merge process.env with .env.local (names with a non-empty value), so `npm run check:env` works without a loaded dev server.
let fileEnv = {};
try { fileEnv = parseEnvFile(readFileSync(".env.local", "utf8")); } catch { /* no .env.local — everything will read as missing, which is the point */ }
const env = { ...fileEnv, ...Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined && value !== "")) };

const report = (label, names) => {
  const missing = missingNames(names, env);
  console.log(`\n${label}: ${names.length - missing.length}/${names.length} set`);
  console.log(missing.length ? "  missing: " + missing.join(", ") : "  all set");
  return missing.length;
};

console.log("Environment check (names only, values never printed)");
const clientMissing = report("Connected mode (required to leave preview)", CLIENT);
report("Server service account for Discover learning and verification emails (server-only)", SERVER);
report("Verification email, required for sign-up (server-only; not needed with emulators)", EMAIL);
report("Emulator hosts (only when NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true)", EMULATOR);
console.log(`\nUSE_FIREBASE_EMULATORS: ${env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true" ? "true" : "(unset)"}`);
console.log(clientMissing === 0 ? "\n→ Connected mode: all five client values are set." : `\n→ Preview mode: ${clientMissing} client value(s) missing above.`);
