import Anthropic from '@anthropic-ai/sdk';
import { connection } from 'next/server';
import { adminServices } from '@/lib/firebase-admin';
import { buildClaudeRequest, claimUsage, handleSuggestionRequest, noStore, saveEstimate, suggestionFeatures } from '@/lib/listing-suggestions-server';

export const runtime = 'nodejs';
const CLAUDE_TIMEOUT_MS = 45_000;

export async function GET() {
  // Wait for a real request, so the switches are read while the app is running, not when it's built.
  await connection();
  return Response.json(suggestionFeatures(process.env), { headers: noStore });
}

export async function POST(request: Request) {
  return handleSuggestionRequest(request, {
    features: suggestionFeatures(process.env),
    verifyToken: async token => {
      try { return await adminServices().auth.verifyIdToken(token, true); } catch (error) {
        // Firebase uses auth/ codes for bad tokens. Anything else means the server's Firebase setup isn't working.
        if ((error as { code?: string }).code?.startsWith('auth/')) throw error;
        return null;
      }
    },
    claimUsage: async uid => claimUsage(adminServices().db, uid, Date.now()),
    saveEstimate: async (uid, listingId, condition) => saveEstimate(adminServices().db, uid, listingId, condition, Date.now()),
    callClaude: async photos => new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: CLAUDE_TIMEOUT_MS, logLevel: 'off' })
      // The SDK timeout only covers the start of a reply, so this signal also stops one that stalls partway through.
      // It also stops when the seller skips or leaves. A call that's already been sent may still be charged.
      .beta.messages.create(buildClaudeRequest(photos), { signal: AbortSignal.any([request.signal, AbortSignal.timeout(CLAUDE_TIMEOUT_MS)]) }),
  });
}
