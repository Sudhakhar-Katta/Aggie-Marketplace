// Runs the real scripts/session-check.js file in a node:vm context with a fake IndexedDB and console, so tests
// exercise exactly what the operator pastes. Only the SETTINGS block is replaced. Not a test file by itself.
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const SNIPPET = new URL("../scripts/session-check.js", import.meta.url);
const SETTINGS_BLOCK = /(\/\/ ----- SETTINGS \(edit these\) -----\n)[\s\S]*?(\n\s*\/\/ ----- END OF SETTINGS -----)/;

/** The key the site's default Firebase app uses for its saved user. */
export const sessionKey = (apiKey = "demo-api-key") => `firebase:authUser:${apiKey}:[DEFAULT]`;

/**
 * A minimal read-only IndexedDB. `entries` is the object store's content ([{ fbase_key, value }]), or null when the
 * database doesn't exist. Any write, delete or versioned open is recorded in `violations` and throws.
 */
export function fakeIndexedDB(entries) {
  const state = { violations: [], created: false, closed: false, opens: 0 };
  const later = fn => setTimeout(fn, 0);
  const forbid = name => () => { state.violations.push(name); throw new Error(`forbidden: ${name}`); };
  const db = {
    objectStoreNames: { contains: name => entries !== null && name === "firebaseLocalStorage" },
    transaction(names, mode) {
      if (mode !== "readonly") forbid(`transaction(${mode})`)();
      return {
        objectStore() {
          return {
            getAll() { const req = {}; later(() => { req.result = structuredClone(entries ?? []); req.onsuccess?.(); }); return req; },
            get() { const req = {}; later(() => { req.onerror?.(); }); return req; },
            put: forbid("put"), add: forbid("add"), delete: forbid("delete"), clear: forbid("clear"),
          };
        },
      };
    },
    close() { state.closed = true; },
    createObjectStore: forbid("createObjectStore"),
  };
  const indexedDB = {
    open(name, version) {
      state.opens++;
      if (version !== undefined) state.violations.push("open with a version");
      if (name !== "firebaseLocalStorageDb") state.violations.push(`open(${name})`);
      const request = {};
      later(() => {
        if (entries === null) {
          let aborted = false;
          request.result = db;
          request.transaction = { abort() { aborted = true; } };
          request.onupgradeneeded?.();
          if (aborted) { request.error = { name: "AbortError" }; request.onerror?.(); return; }
          state.created = true; // the snippet let an empty database be created
        }
        request.result = db;
        request.onsuccess?.();
      });
      return request;
    },
    deleteDatabase: forbid("deleteDatabase"),
  };
  return { indexedDB, state };
}

/** Run the snippet. Returns its report (a plain copy), everything it printed, the fake-DB state and fetch calls. */
export async function runSessionCheck({ settings, entries, fetch }) {
  const source = await readFile(SNIPPET, "utf8");
  if (!SETTINGS_BLOCK.test(source)) throw new Error("SETTINGS block not found in scripts/session-check.js");
  const code = source.replace(SETTINGS_BLOCK, (_, start, end) => `${start}  const SETTINGS = ${JSON.stringify(settings)};${end}`);
  const printed = [];
  const capture = (...args) => printed.push(args.map(String).join(" "));
  const { indexedDB, state } = fakeIndexedDB(entries);
  const fetchCalls = [];
  const context = vm.createContext({
    console: { log: capture, info: capture, warn: capture, error: capture, debug: capture },
    indexedDB, atob, TextDecoder, setTimeout,
    fetch: async (url, init) => { fetchCalls.push({ url: String(url), init }); return fetch(url, init); },
  });
  const report = await vm.runInContext(code, context, { filename: "session-check.js" });
  return { report: JSON.parse(JSON.stringify(report)), printed: printed.join("\n"), db: state, fetchCalls };
}

/** Base64url without padding. */
const b64url = value => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

/** An unsigned JWT-shaped token with this payload (enough for the snippet, which only decodes the payload). */
export function fakeIdToken(payload) {
  return `${b64url({ alg: "RS256", typ: "JWT" })}.${b64url(payload)}.${b64url("signature-not-checked")}`;
}
