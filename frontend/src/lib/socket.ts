import { io, type Socket } from 'socket.io-client';

/**
 * Where the realtime server is. VITE_API_URL is the API base (for example
 * `https://example.com/api` or `/api`); socket.io lives on the same host at
 * `/socket.io`, so only the origin is kept. A relative API URL means the page's
 * own origin (`undefined` tells socket.io to use it).
 */
export function socketServerUrl(apiUrl: string = import.meta.env.VITE_API_URL || '/api'): string | undefined {
  if (/^https?:\/\//i.test(apiUrl)) return new URL(apiUrl).origin;
  return undefined;
}

/**
 * Opens the realtime connection for the signed-in user. The server reads the
 * token and joins the user's own message rooms, so no `join` event is sent.
 */
export function connectSocket(token: string): Socket {
  const url = socketServerUrl();
  const options = { auth: { token } };
  return url ? io(url, options) : io(options);
}
