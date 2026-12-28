// The preview is served to this machine alone. A name another site points at it (DNS rebinding) reaches
// the same socket, so a request is answered only when it names a loopback host.
import type { IncomingMessage, ServerResponse } from "node:http";

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

export function loopbackOnly(request: IncomingMessage, response: ServerResponse, next: () => void): void {
  if (LOOPBACK.test(request.headers.host ?? "")) return next();
  response.writeHead(403).end();
}
