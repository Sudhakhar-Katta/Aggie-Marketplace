import { OAuth2Client } from 'google-auth-library';
import { adminServices } from '@/lib/firebase-admin';
import { createGoogleSignInHandler } from '@/lib/google-signin-server';

// UC Davis Google is the only way to sign in. See createGoogleSignInHandler for the checks, in order.
export const runtime = 'nodejs';

// One client for the whole server process, so Google's keys are downloaded once and reused until they expire.
const oauthClient = new OAuth2Client();

export const POST = createGoogleSignInHandler({
  oauthClient,
  // Inlined by `next build`: set it for BUILD and RUNTIME (see GoogleSignInDeps.clientId).
  clientId: () => process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
  services: adminServices,
});
