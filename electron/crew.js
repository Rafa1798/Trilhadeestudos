'use strict';
// Tripulação: mini servidor HTTP (recebe o resumo do amigo) + cliente (envia o seu / lê o local).
const http = require('http');
const os = require('os');
const crypto = require('crypto');

const MAX_BODY = 3 * 1024 * 1024;
const MAX_SNAPS = 20;
const TTL = 7 * 24 * 3600 * 1000;
const ID_RE = /^[\w-]{3,64}$/;

function radminIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) for (const n of nets[name] || []) {
    if (n.family === 'IPv4' && !n.internal && /^26\./.test(n.address)) return n.address;
  }
  return null;
}
const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
const authOk = (header, token) => {
  const m = /^Bearer (.+)$/.exec(header || '');
  return !!m && crypto.timingSafeEqual(digest(m[1]), digest(token));
};

function createCrew() {
  let servers = [];
  const snaps = new Map();

  function handler(token) {
    return (req, res) => {
      const send = (code, obj) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b), 'Cache-Control': 'no-store' }); res.end(b); };
      if (req.url.split('?')[0] !== '/v1/snapshot') return send(404, { ok: false, error: 'not found' });
      if (!authOk(req.headers.authorization, token)) return send(401, { ok: false, error: 'senha incorreta' });
      if (req.method === 'GET') {
        const now = Date.now();
        for (const [k, v] of snaps) if (now - v.receivedAt > TTL) snaps.delete(k);
        return send(200, { ok: true, data: [...snaps.values()] });
      }
      if (req.method !== 'POST') return send(405, { ok: false, error: 'método' });
      let size = 0; const parts = []; let dead = false;
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) { dead = true; send(413, { ok: false, error: 'grande demais' }); req.destroy(); return; }
        parts.push(c);
      });
      req.on('end', () => {
        if (dead) return;
        try {
          const o = JSON.parse(Buffer.concat(parts).toString('utf8'));
          if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !ID_RE.test(o.id)) return send(400, { ok: false, error: 'resumo inválido' });
          if (!snaps.has(o.id) && snaps.size >= MAX_SNAPS) return send(429, { ok: false, error: 'limite' });
          snaps.set(o.id, { ...o, receivedAt: Date.now() });
          send(200, { ok: true });
        } catch (e) { send(400, { ok: false, error: 'json inválido' }); }
      });
    };
  }

  function listenOn(h, port, token) {
    return new Promise((resolve) => {
      const s = http.createServer(handler(token));
      s.headersTimeout = 10000; s.requestTimeout = 15000;
      s.once('error', (e) => resolve({ error: e.code === 'EADDRINUSE' ? 'porta ' + port + ' já está em uso' : e.message }));
      s.listen(port, h, () => resolve({ server: s }));
    });
  }
  // Escuta no IP do Radmin (amigo) E em 127.0.0.1 (o próprio app lê o que o amigo enviou).
  async function start({ port, token, host }) {
    port = Number(port);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return { ok: false, error: 'porta inválida (use 1024–65535)' };
    if (typeof token !== 'string' || token.length < 12) return { ok: false, error: 'senha curta (mínimo 12 caracteres)' };
    await stop();
    const hosts = host ? [host] : (radminIp() ? [radminIp(), '127.0.0.1'] : ['0.0.0.0']);
    const started = [];
    for (const h of hosts) {
      const r = await listenOn(h, port, token);
      if (r.error) { for (const x of started) x.close(); return { ok: false, error: r.error }; }
      started.push(r.server);
    }
    servers = started;
    return { ok: true, host: hosts.join(' + '), port, ip: radminIp() };
  }
  function stop() {
    return new Promise((resolve) => {
      const list = servers; servers = []; snaps.clear();
      if (!list.length) return resolve();
      let n = list.length;
      for (const s of list) { s.close(() => { if (--n === 0) resolve(); }); if (s.closeAllConnections) s.closeAllConnections(); }
    });
  }

  function request(cfg, path, body) {
    return new Promise((resolve) => {
      try {
        if (!cfg || !/^[\w.-]{1,100}$/.test(String(cfg.host))) return resolve({ ok: false, error: 'IP inválido' });
        const port = Number(cfg.port);
        if (!Number.isInteger(port) || port < 1 || port > 65535) return resolve({ ok: false, error: 'porta inválida' });
        if (path !== '/v1/snapshot') return resolve({ ok: false, error: 'rota inválida' });
        const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
        const req = http.request({ host: cfg.host, port, path, method: payload ? 'POST' : 'GET', timeout: 4000,
          headers: Object.assign({ Authorization: 'Bearer ' + cfg.token }, payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}) }, (res) => {
          let size = 0; const parts = [];
          res.on('data', (c) => { size += c.length; if (size > MAX_BODY + 1024) { req.destroy(); return; } parts.push(c); });
          res.on('end', () => {
            try { const j = JSON.parse(Buffer.concat(parts).toString('utf8')); resolve(res.statusCode === 200 ? { ok: true, data: j.data } : { ok: false, error: j.error || 'HTTP ' + res.statusCode }); }
            catch (e) { resolve({ ok: false, error: 'resposta inválida' }); }
          });
        });
        req.on('timeout', () => { req.destroy(); resolve({ ok: false, error: 'tempo esgotado' }); });
        req.on('error', (e) => resolve({ ok: false, error: e.code === 'ECONNREFUSED' ? 'amigo ainda não conectou' : e.code || e.message }));
        if (payload) req.write(payload);
        req.end();
      } catch (e) { resolve({ ok: false, error: e.message }); }
    });
  }
  return { start, stop, request };
}
module.exports = { createCrew, radminIp };
