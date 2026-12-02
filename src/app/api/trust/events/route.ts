import { adminServices } from '@/lib/firebase-admin';
import { hasUcDavisAccess } from '@/lib/access';
import { parseTrustInput, planTrustEvents, toTrustListing, TrustInputError, type TrustConversation } from '@/lib/trust-events';

// Records trust events for the Python trust agent (ml/trust/agent.py), which rescores the students in trustQueue
// and has Claude review flagged ones. Clients can't write trust collections directly (firestore.rules).
export const runtime = 'nodejs';

const millis = (value: unknown) => (value && typeof (value as { toMillis?: () => number }).toMillis === 'function' ? (value as { toMillis: () => number }).toMillis() : typeof value === 'number' ? value : 0);

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return Response.json({ error: 'Student sign-in required.' }, { status: 401, headers });
  try {
    const { auth, db } = adminServices();
    let identity;
    try { identity = await auth.verifyIdToken(token, true); } catch { return Response.json({ error: 'Sign in again to continue.' }, { status: 401, headers }); }
    // The whole decoded token, never its email: only sign-ins made by /api/auth/google carry the mark.
    if (!hasUcDavisAccess(identity)) return Response.json({ error: 'Sign in with UC Davis Google to continue.' }, { status: 403, headers });
    const text = await request.text();
    if (text.length > 4096) return Response.json({ error: 'Request too large.' }, { status: 413, headers });
    let body: Record<string, unknown>;
    try { body = JSON.parse(text); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400, headers }); }
    if (typeof body?.conversationId !== 'string' || !body.conversationId) throw new TrustInputError('Missing conversation.');
    const input = parseTrustInput(body);

    const conversationSnap = await db.doc(`conversations/${body.conversationId}`).get();
    if (!conversationSnap.exists) throw new TrustInputError('This conversation is no longer available.');
    const data = conversationSnap.data()!;
    const conversation: TrustConversation = {
      id: conversationSnap.id, listingId: data.listingId, buyerId: data.buyerId, sellerId: data.sellerId, participantIds: data.participantIds ?? [],
      startedAtMs: millis(conversationSnap.createTime), requestStatus: data.requestStatus,
      failedMeetup: data.failedMeetup ? { reason: data.failedMeetup.reason, reportedBy: data.failedMeetup.reportedBy, reportedAtMs: millis(data.failedMeetup.reportedAt), resolution: data.failedMeetup.resolution } : null,
    };
    const listingSnap = await db.doc(`listings/${conversation.listingId}`).get();
    // Saved by /api/listing-suggestions each time Claude gives a usable rating.
    const estimates = listingSnap.data()?.conditionSource === 'ai-estimate'
      ? (await db.collection('aiEstimates').where('listingId', '==', conversation.listingId).get()).docs.map(item => item.data()) : [];
    const listing = listingSnap.exists ? toTrustListing(listingSnap.data()!, estimates, conversation) : null;
    const now = Date.now();
    const plan = planTrustEvents(conversation, listing, identity.uid, input, now);

    let written = 0;
    for (const event of plan.events) {
      try { await db.doc(`trustEvents/${event.id}`).create(event); written += 1; }
      catch (error) { if ((error as { code?: number }).code !== 6) throw error; } // 6 = ALREADY_EXISTS: idempotent
    }
    if (input.kind !== 'sync' && plan.events.length && !written) return Response.json({ error: "You've already sent this." }, { status: 409, headers });
    if (written) {
      const names: Record<string, string> = { [conversation.buyerId]: data.buyerName, [conversation.sellerId]: data.sellerName };
      for (const uid of plan.subjects) {
        const subjectRef = db.doc(`trustSubjects/${uid}`);
        if (!(await subjectRef.get()).exists) {
          let createdAt = now;
          try { createdAt = Date.parse((await auth.getUser(uid)).metadata.creationTime) || now; } catch { /* keep now */ }
          await subjectRef.set({ displayName: names[uid] || 'Student', createdAt, demo: false });
        }
        await db.doc(`trustQueue/${uid}`).set({ queuedAt: now, demo: false });
      }
    }
    return Response.json({ recorded: written }, { headers });
  } catch (error) {
    if (error instanceof TrustInputError) return Response.json({ error: error.message }, { status: 400, headers });
    return Response.json({ error: 'Unable to save right now. Try again later.' }, { status: 503, headers });
  }
}
