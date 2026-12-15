'use strict';
// Runs the Windows shell icon extraction on its own thread so the app never waits for it.
const { parentPort } = require('worker_threads');
const SH = require('./shell');
parentPort.on('message', ({ id, p, size }) => {
  let r = null;
  try { r = SH.shellIcon(p, size); } catch { r = null; }
  parentPort.postMessage(r ? { id, w: r.width, h: r.height, buf: r.bgra } : { id });
});
