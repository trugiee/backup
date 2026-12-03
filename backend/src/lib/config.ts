import 'dotenv/config';

// Central place for secrets. The server refuses to start without JWT_SECRET so
// a forgotten environment variable can never fall back to a guessable key.
const secret = process.env.JWT_SECRET;

if (!secret || secret.length < 32) {
  throw new Error(
    'JWT_SECRET must be set to a random string of at least 32 characters. ' +
      'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"'
  );
}

export const JWT_SECRET: string = secret;

/**
 * The website address used in links the server sends (payment return pages,
 * password reset emails). FRONTEND_URL may list several sites separated by
 * commas; the first one is used.
 */
export function primaryFrontendUrl(): string {
  const first = (process.env.FRONTEND_URL || '').split(',')[0]?.trim().replace(/\/$/, '');
  return first || 'http://localhost:5173';
}

/**
 * Google OAuth client the web sign-in button uses. Tokens issued to any other
 * client are refused. Client ids are public, so the current one is the default.
 */
export const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID || '697894913360-879mqud5sqfh17cmcrcq92um12pav4ci.apps.googleusercontent.com';
