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

// Every path but KIP's own goes to the server, as in production: Signal K APIs, plugins and the
// web apps KIP embeds (Freeboard-SK, anchor alarms, the Admin UI).
export default {
  '^/(?!@mxtommy/kip(/|$))': { target, changeOrigin: true, secure: false, ws: true, configure: sameOrigin }
};
