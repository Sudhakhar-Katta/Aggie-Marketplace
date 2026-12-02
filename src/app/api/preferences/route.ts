import { adminServices } from '@/lib/firebase-admin';
import { ComparisonService } from '@/lib/comparison-service';
import { hasUcDavisAccess } from '@/lib/access';

export const runtime = 'nodejs';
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
    let body;
    try { body = JSON.parse(text); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400, headers }); }
    const service = new ComparisonService(db);
    if (!['next', 'submit'].includes(body?.action)) throw new Error('Invalid action.');
    const result = body.action === 'next' ? await service.next(identity.uid, body.constraints, body.exclude) : await service.submit(identity.uid, body);
    return Response.json(result, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const expected = /Invalid |Comparison expired|Comparisons require|Idempotency key|Furniture is no longer|This pair|Preference schema/.test(message);
    return Response.json({ error: expected ? message : 'Preference learning is unavailable. Check the server Firebase configuration or try again.' }, { status: expected ? 400 : 503, headers });
  }
}
