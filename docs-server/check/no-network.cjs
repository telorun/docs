// Preloaded into the `telo check` of a manifest the model wrote: it reads the warmed cache and
// nothing else, so no import or source in it can reach a host.
const net = require("node:net");

net.Socket.prototype.connect = function () {
  throw new Error("a manifest is checked with the network off");
};
