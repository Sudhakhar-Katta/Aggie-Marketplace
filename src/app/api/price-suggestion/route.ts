import Anthropic from '@anthropic-ai/sdk';
import { connection } from 'next/server';
import { adminServices } from '@/lib/firebase-admin';
import { claimUsage, noStore } from '@/lib/listing-suggestions-server';
import { handlePriceRequest, PRICE_ROUTE, priceSuggestionsEnabled } from '@/lib/price-suggestions-server';

export const runtime = 'nodejs';
// Per call. A request makes two calls, one after the other, or three when the handler asks for one reply again.
const CLAUDE_TIMEOUT_MS = 45_000;

export async function GET() {
  // Wait for a real request, so the switch is read while the app is running, not when it's built.
  await connection();
  const enabled = priceSuggestionsEnabled(process.env);
  return Response.json({ enabled, photo: enabled && PRICE_ROUTE === 'd' }, { headers: noStore });
}

export async function POST(request: Request) {
  return handlePriceRequest(request, {
    enabled: priceSuggestionsEnabled(process.env),
    now: () => Date.now(),
    verifyToken: async token => {
      try { return await adminServices().auth.verifyIdToken(token, true); } catch (error) {
        // Firebase uses auth/ codes for bad tokens. Anything else means the server's Firebase setup isn't working.
        if ((error as { code?: string }).code?.startsWith('auth/')) throw error;
        return null;
      }
    },
    claimUsage: async uid => claimUsage(adminServices().db, uid, Date.now(), 'priceUsage'),
    // No retries by the client. The handler sends one call again at most, and only for a reply that fails its checks, so one
    // request can't cost more than three calls. The signal stops a reply that stalls, or a seller who leaves.
    callClaude: async params => new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: CLAUDE_TIMEOUT_MS, logLevel: 'off' })
      .beta.messages.create(params, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(CLAUDE_TIMEOUT_MS)]) }),
  });
}
