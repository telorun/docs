// The preview's `/answers`: forwarded to the server `ASK_URL` names as the documentation's own origin,
// which is the one a docs-server answers. The answer is passed on as it streams.
import { request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import { request as httpsRequest } from "node:https";

const ORIGIN = "https://docs.telo.run";

export function answersProxy(server: string, log: (line: string) => void) {
  const target = new URL(`${server}/answers`);
  const send = target.protocol === "https:" ? httpsRequest : httpRequest;
  return (request: IncomingMessage, response: ServerResponse, next: () => void): void => {
    if ((request.url ?? "").split("?")[0] !== "/answers") return next();
    // Only the preview's own pages: another site in the same browser gets no question through.
    const { origin, host } = request.headers;
    if (origin !== undefined && URL.parse(origin)?.host !== host) {
      response.writeHead(403).end();
      return;
    }
    const headers: Record<string, string> = { origin: ORIGIN };
    for (const name of ["content-type", "content-length", "accept"] as const) {
      const value = request.headers[name];
      if (value !== undefined) headers[name] = value;
    }
    const upstream = send(target, { method: request.method, headers }, (answer) => {
      response.writeHead(answer.statusCode!, answer.headers);
      answer.pipe(response);
      answer.on("error", () => response.destroy());
    });
    upstream.on("error", (error) => {
      // A reader who left ends the request this way too.
      if (response.destroyed) return;
      log(`error    ${target.origin} did not answer: ${error.message}`);
      if (response.headersSent) response.destroy();
      else response.writeHead(502).end();
    });
    // A closed panel or page stops the answer at the server too.
    response.on("close", () => {
      if (!response.writableFinished) upstream.destroy();
    });
    request.pipe(upstream);
  };
}
