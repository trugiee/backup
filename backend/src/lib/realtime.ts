import type { Server, Socket } from 'socket.io';
import { verifySessionToken, AuthUser } from '../middleware/auth';

/**
 * Lets a socket connect only with a valid session token, sent by the client as
 * `io(url, { auth: { token } })`. The user it belongs to is kept on the socket.
 */
export function socketAuth(socket: Socket, next: (err?: Error) => void) {
  const token = socket.handshake.auth?.token;
  if (typeof token !== 'string' || !token) {
    next(new Error('Unauthorized'));
    return;
  }
  try {
    socket.data.user = verifySessionToken(token);
    next();
  } catch {
    next(new Error('Unauthorized'));
  }
}

/**
 * Puts the socket in the rooms for its own user: their id, plus their collector
 * id if an exhibitor also has a collector account. The client never picks a room,
 * so nobody can listen to someone else's messages.
 */
export function joinOwnRooms(socket: Socket) {
  const user = socket.data.user as AuthUser | undefined;
  if (!user) {
    socket.disconnect(true);
    return;
  }
  socket.join(user.id);
  if (user.collectorId && user.collectorId !== user.id) socket.join(user.collectorId);
}

export function setUpRealtime(io: Server) {
  io.use(socketAuth);
  io.on('connection', (socket) => {
    joinOwnRooms(socket);
  });
}
