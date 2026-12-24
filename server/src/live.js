import { Server } from 'socket.io';
import { passTyping } from './lib/chats.js';
import { sameOrigin } from './lib/origin.js';
import { findSession } from './lib/sessions.js';

// Live updates. Everything is written through the API; this only tells open tabs about it.
export function createLive(server, site) {
  const io = new Server(server, {
    serveClient: false,
    maxHttpBufferSize: 10_000,
    allowRequest: (req, done) => done(null, sameOrigin(req)),
  });

  io.use(async (socket, next) => {
    try {
      const found = await findSession(socket.handshake.headers.cookie);
      if (!found) return next(new Error('signed out'));
      socket.data.user = String(found.session.user._id);
      socket.join([`person:${socket.data.user}`, `session:${found.session._id}`]);
      return next();
    } catch (error) {
      return next(error);
    }
  });

  io.on('connection', (socket) => {
    let last = 0;
    socket.on('typing', (chat) => {
      if (Date.now() - last < 1000) return;
      last = Date.now();
      passTyping(site, socket.data.user, chat?.id).catch(console.error);
    });
  });

  return {
    tell: (user, event, data) => io.to(`person:${user}`).emit(event, data),
    isHere: (user) => io.sockets.adapter.rooms.has(`person:${user}`),
    signOut: (sessions) => {
      if (sessions.length) io.in(sessions.map((id) => `session:${id}`)).disconnectSockets(true);
    },
    // Resolves once the last connection has gone, the ordinary ones included.
    close: () => new Promise((resolve) => io.close(() => resolve())),
  };
}
