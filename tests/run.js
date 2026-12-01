'use strict';
// Testes automáticos dos módulos de dados e de rede (rodam sem abrir o Electron): npm test
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore, findLegacy } = require('../electron/store');
const { createCrew } = require('../electron/crew');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'db-test-'));

  // store: salvar, backup e leitura
  const s = createStore(path.join(tmp, 'novo'));
  assert.strictEqual(s.load(), null);
  s.save({ subjects: ['A'], sessions: [{ duration: 60 }] });
  s.save({ subjects: ['A'], sessions: [{ duration: 60 }, { duration: 90 }] });
  assert.strictEqual(s.load().sessions.length, 2);
  fs.writeFileSync(s.file, '{quebrado');
  assert.strictEqual(s.load().sessions.length, 1, 'deve cair no backup se o arquivo quebrar');

  // migração: acha o JSON antigo em outra pasta do AppData
  const appData = path.join(tmp, 'AppData');
  fs.mkdirSync(path.join(appData, 'meu-app-antigo', 'data'), { recursive: true });
  fs.writeFileSync(path.join(appData, 'meu-app-antigo', 'data', 'estudos.json'), JSON.stringify({ subjects: ['M'], sessions: [{ subject: 'M', duration: 3600, date: new Date().toISOString() }, { subject: 'M', duration: 1800, date: new Date().toISOString() }] }));
  fs.mkdirSync(path.join(appData, 'outro'), { recursive: true });
  fs.writeFileSync(path.join(appData, 'outro', 'config.json'), JSON.stringify({ theme: 'dark' }));
  const found = findLegacy(appData, path.join(appData, 'novo'));
  assert.ok(found && found.n === 2, 'deve achar os dados antigos');

  // crew: servidor + cliente
  const A = createCrew(), B = createCrew();
  const tok = 'senha-de-teste-123';
  assert.strictEqual((await A.start({ port: 80, token: tok })).ok, false);
  assert.strictEqual((await A.start({ port: 43991, token: 'curta' })).ok, false);
  assert.strictEqual((await A.start({ port: 43991, token: tok, host: '127.0.0.1' })).ok, true);
  assert.strictEqual((await B.start({ port: 43991, token: tok, host: '127.0.0.1' })).ok, false, 'porta em uso');
  const cfg = { host: '127.0.0.1', port: 43991, token: tok };
  assert.strictEqual((await B.request({ ...cfg, token: 'errada-errada-1' }, '/v1/snapshot')).ok, false, 'senha errada deve falhar');
  assert.strictEqual((await B.request(cfg, '/v1/snapshot', { id: 'ab', x: 1 })).ok, false, 'id curto deve falhar');
  assert.strictEqual((await B.request(cfg, '/v1/snapshot', { id: 'crew-b12345', name: 'B', v: 1 })).ok, true);
  const got = await B.request(cfg, '/v1/snapshot');
  assert.ok(got.ok && got.data.length === 1 && got.data[0].id === 'crew-b12345' && got.data[0].receivedAt);
  assert.strictEqual((await B.request(cfg, '/outra-rota')).ok, false);
  assert.strictEqual((await B.request({ ...cfg, host: 'a b;c' }, '/v1/snapshot')).ok, false);
  const big = await B.request(cfg, '/v1/snapshot', { id: 'crew-grande1', blob: 'x'.repeat(3.5 * 1024 * 1024) });
  assert.strictEqual(big.ok, false, 'corpo gigante deve ser recusado');
  await A.stop();
  assert.strictEqual((await B.request(cfg, '/v1/snapshot')).ok, false, 'servidor parado não responde');

  // cenário real: servidor sem host forçado deve responder no loopback (leitura local do app)
  const C = createCrew();
  const rc = await C.start({ port: 43992, token: tok });
  assert.strictEqual(rc.ok, true);
  assert.ok(rc.ip === null || /^26\./.test(rc.ip), 'ip do Radmin (ou null)');
  assert.strictEqual((await B.request({ host: '127.0.0.1', port: 43992, token: tok }, '/v1/snapshot')).ok, true, 'leitura local em 127.0.0.1 deve funcionar');
  await C.stop();

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('Todos os testes passaram.');
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
