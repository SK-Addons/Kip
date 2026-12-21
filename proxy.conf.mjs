// Dev server proxy (`ng serve --configuration=dev`): sends every path but KIP's to the server chosen by
// `npm run dev` (scripts/dev-server.mjs), so KIP and Signal K share one address as in production.
import { currentServerUrl } from './scripts/dev-servers.mjs';

const target = currentServerUrl();

// The server sees requests as coming from its own address, as for KIP served by the server itself.
const sameOrigin = proxy => {
  const setOrigin = proxyReq => {
    if (proxyReq.getHeader('origin')) proxyReq.setHeader('origin', target);
  };
  proxy.on('proxyReq', setOrigin);
  proxy.on('proxyReqWs', setOrigin);
};

// A browser that reloads or leaves the page (a reload after a code change, a sign-in that goes to the SSO
// provider) cuts its WebSocket while the server still sends data. The write then fails with EPIPE or
// ECONNRESET, which Vite reports as a "ws proxy error". The connection is simply gone, so those two stay
// quiet; any other error is still reported.
const DISCONNECTS = new Set(['EPIPE', 'ECONNRESET']);
const isDisconnect = error => DISCONNECTS.has(error?.code);
const dropDisconnectErrors = emitter => {
  const emit = emitter.emit.bind(emitter);
  emitter.emit = (event, ...args) => (event === 'error' && isDisconnect(args[0]) ? true : emit(event, ...args));
};
const quietDisconnects = proxy => {
  const emit = proxy.emit.bind(proxy);
  proxy.emit = (event, error, req, socket, ...rest) => {
    // A WebSocket error (no HTTP response to answer): close the socket and report nothing.
    if (event === 'error' && isDisconnect(error) && socket && !('req' in socket)) {
      socket.destroy?.();
      return true;
    }
    return emit(event, error, req, socket, ...rest);
  };
  proxy.on('proxyReqWs', (_proxyReq, _req, socket) => dropDisconnectErrors(socket));
};

const configure = proxy => {
  sameOrigin(proxy);
  quietDisconnects(proxy);
};

// Every path but KIP's own goes to the server, as in production: Signal K APIs, plugins and the
// web apps KIP embeds (Freeboard-SK, anchor alarms, the Admin UI).
export default {
  '^/(?!@mxtommy/kip(/|$))': { target, changeOrigin: true, secure: false, ws: true, configure }
};
