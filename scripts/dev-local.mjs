// `npm run dev:local` — run the app against LOCAL Firebase emulators, never the real project.
// Starts the Auth/Firestore/Storage emulators for demo-aggie-furniture-plus, waits for their ports,
// then runs `next dev` with a demo web config. Real values in .env.local are ignored (blanked by name;
// nothing is read out or printed). Works from PowerShell, cmd or bash. Ctrl+C stops both.
// Prerequisites: Java 21+ on PATH and the Firebase CLI (`npm i -g firebase-tools`).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { DEMO_PROJECT, EMULATOR_PORTS, localDevEnv, parseEnvFile } from "./lib/env.mjs";

const windows = process.platform === "win32";
const envLocalNames = existsSync(".env.local") ? Object.keys(parseEnvFile(readFileSync(".env.local", "utf8"))) : [];
const env = localDevEnv(process.env, envLocalNames);

const children = [];
function run(command, args, options = {}) {
  const child = spawn(command, args, { stdio: "inherit", shell: windows, env, ...options });
  children.push(child);
  return child;
}
function stopAll(code = 0) {
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue;
    if (windows) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill("SIGINT");
  }
  process.exit(code);
}
process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));

function portOpen(port) {
  return new Promise(resolve => {
    const socket = connect({ host: "127.0.0.1", port });
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => resolve(false));
  });
}
async function waitForPorts(ports, timeoutMs = 120_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if ((await Promise.all(ports.map(portOpen))).every(Boolean)) return;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error(`Emulators did not open ports ${ports.join(", ")} within ${timeoutMs / 1000}s.`);
}

console.log(`dev:local → emulators for ${DEMO_PROJECT} (auth ${EMULATOR_PORTS.auth}, firestore ${EMULATOR_PORTS.firestore}, storage ${EMULATOR_PORTS.storage}); .env.local values are ignored.`);
const emulators = run("firebase", ["emulators:start", "--project", DEMO_PROJECT, "--only", "auth,firestore,storage"]);
emulators.on("exit", code => { console.error(`Firebase emulators exited (${code}). Check that Java 21+ and the Firebase CLI are installed.`); stopAll(code ?? 1); });

try { await waitForPorts(Object.values(EMULATOR_PORTS)); }
catch (error) { console.error((error).message); stopAll(1); }

console.log("Emulators ready. Starting next dev on http://127.0.0.1:3000 (Emulator UI: http://127.0.0.1:4000).");
console.log("Sign in with the emulator test sign-in on /login or /welcome (it never appears in production builds).");
console.log("Seed sample listings from another terminal:  $env:FIRESTORE_EMULATOR_HOST=\"127.0.0.1:8080\"; $env:FIREBASE_AUTH_EMULATOR_HOST=\"127.0.0.1:9099\"; npm run seed:local");
const next = run("npx", ["next", "dev", "--hostname", "127.0.0.1"]);
next.on("exit", code => stopAll(code ?? 0));
