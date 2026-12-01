'use strict';
// Persistência em arquivo JSON: escrita atômica, cópia de segurança e migração dos dados antigos.
const fs = require('fs');
const path = require('path');

const SKIP_DIRS = new Set(['cache', 'code cache', 'gpucache', 'dawncache', 'local storage', 'session storage', 'indexeddb', 'blob_storage',
  'network', 'shared dictionary', 'service worker', 'crashpad', 'node_modules', 'dist', 'logs']);
const MAX_JSON = 60 * 1024 * 1024;

function createStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'dados.json');
  const bak = path.join(dir, 'dados.backup.json');

  function load() {
    for (const f of [file, bak]) {
      try {
        if (!fs.existsSync(f)) continue;
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        if (d && typeof d === 'object') return d;
      } catch (e) { /* tenta o backup */ }
    }
    return null;
  }

  function save(data) {
    if (!data || typeof data !== 'object') throw new Error('dados inválidos');
    const txt = JSON.stringify(data);
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, txt, 'utf8');
    if (fs.existsSync(file) && fs.statSync(file).size > 0) {
      try { fs.copyFileSync(file, bak); } catch (e) { /* segue sem backup */ }
    }
    fs.renameSync(tmp, file);
  }

  return { file, dir, load, save };
}

// Procura, nas pastas de dados de outros apps do usuário (AppData), um JSON com a estrutura do Diário de Bordo antigo.
function findLegacy(appDataDir, ownDir) {
  let best = null;
  const consider = (p) => {
    try {
      const st = fs.statSync(p);
      if (!st.isFile() || st.size < 20 || st.size > MAX_JSON) return;
      const d = JSON.parse(fs.readFileSync(p, 'utf8'));
      const n = d && Array.isArray(d.sessions) ? d.sessions.length : 0;
      if (!n || !Array.isArray(d.subjects)) return;
      if (!best || n > best.n || (n === best.n && st.mtimeMs > best.mtime)) best = { path: p, n, mtime: st.mtimeMs, data: d };
    } catch (e) { /* ignora */ }
  };
  const walk = (dir, depth) => {
    let items = [];
    try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const it of items) {
      const p = path.join(dir, it.name);
      if (it.isDirectory()) {
        if (depth < 2 && !SKIP_DIRS.has(it.name.toLowerCase()) && path.resolve(p) !== path.resolve(ownDir)) walk(p, depth + 1);
      } else if (/\.json$/i.test(it.name)) consider(p);
    }
  };
  walk(appDataDir, 0);
  return best;
}

module.exports = { createStore, findLegacy };
