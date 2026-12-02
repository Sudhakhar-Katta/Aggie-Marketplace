// Runs the real route with a fake database. Checks which chat time it uses and where it finds saved estimates.
import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

const services: { current?: unknown } = {};
(globalThis as Record<string, unknown>).trustRouteServices = services;
// The app's "@/" paths only work in Next.js, so point them at src/. Use the fake services instead of Firebase Admin.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/firebase-admin") return { url: "data:text/javascript,export const adminServices = () => globalThis.trustRouteServices.current;", shortCircuit: true };
    return next(specifier.startsWith("@/") ? new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context);
  },
});
const { POST } = await import("../src/app/api/trust/events/route.ts");

const STARTED = 500; // When Firestore created the chat.
/** Sends the buyer's feedback and returns the saved event types. `clientTime` is the createdAt from the buyer's browser. */
async function feedback({ estimates = [] as object[], flagged = true, clientTime = 9_000_000_000_000 }) {
  const events: string[] = [];
  const saved: Record<string, object> = {
    "conversations/desk_buyer": { listingId: "desk", buyerId: "buyer", sellerId: "seller", participantIds: ["buyer", "seller"], createdAt: clientTime, requestStatus: "completed" },
    "listings/desk": { price: 40, condition: "Like new", ...(flagged ? { conditionSource: "ai-estimate" } : {}) },
  };
  services.current = {
    auth: { verifyIdToken: async () => ({ uid: "buyer", firebase: { sign_in_provider: "custom" }, ucdavis: true }), getUser: async () => ({ metadata: {} }) },
    db: {
      doc: (path: string) => ({
        get: async () => ({ id: path.split("/")[1], exists: path in saved, data: () => saved[path], createTime: { toMillis: () => STARTED } }),
        create: async (event: { type: string }) => { events.push(event.type); },
        set: async () => {},
      }),
      collection: (name: string) => ({ where: (...filter: unknown[]) => ({ get: async () => {
        assert.deepEqual([flagged, name, ...filter], [true, "aiEstimates", "listingId", "==", "desk"]);
        return { docs: estimates.map(estimate => ({ data: () => estimate })) };
      } }) }),
    },
  };
  const response = await POST(new Request("http://localhost/api/trust/events", { method: "POST", headers: { authorization: "Bearer token" },
    body: JSON.stringify({ conversationId: "desk_buyer", kind: "feedback", feltSafe: true, receivedCondition: "Poor" }) }));
  assert.equal(response.status, 200);
  return events;
}
const estimate = (createdAt: number) => ({ listingId: "desk", sellerId: "seller", condition: "Like new", createdAt });
const scored = ["safety-feedback", "condition-feedback"], notScored = ["safety-feedback"];

test("the route uses saved estimates and Firestore's chat time, not the browser's", async () => {
  assert.deepEqual(await feedback({ estimates: [estimate(STARTED - 1)] }), notScored);
  assert.deepEqual(await feedback({ estimates: [estimate(STARTED)] }), scored); // A later browser time can't make this one count.
  assert.deepEqual(await feedback({ estimates: [estimate(STARTED - 1)], clientTime: 1 }), notScored); // An earlier one can't rule this one out.
  assert.deepEqual(await feedback({}), scored);
});

test("the route doesn't look up estimates for a listing without the AI flag", async () => {
  assert.deepEqual(await feedback({ flagged: false, estimates: [estimate(1)] }), scored);
});
