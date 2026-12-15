import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { after, test } from 'node:test';
import { parseSnapshot, startServer } from './api.mjs';

const example = JSON.parse(await readFile(new URL('./example.json', import.meta.url), 'utf8'));
const first = example.datasets[0];
const source = first.rows.map(row => ({ ...row, extra: 'excluded' }));
const sets = parseSnapshot('\uFEFF' + JSON.stringify({
  ...example, datasets: [{ ...first, rows: source, privateField: 'excluded' }]
}));
const { server, token, url } = await startServer(sets);
after(() => new Promise(resolve => server.close(resolve)));

const list = '/v1/datasets';
const table = list + '/schedule';
const auth = { authorization: 'Bearer ' + token };
function send(path, headers = auth, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: server.address().port, path, method, headers, agent: false }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({
        status: res.statusCode, headers: res.headers, data: body && JSON.parse(body)
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('只监听 IPv4 回环地址，令牌每次重新生成', async () => {
  assert.equal(server.address().address, '127.0.0.1');
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.match(token, /^[0-9a-f]{64}$/);
  const other = await startServer(sets);
  try {
    assert.notEqual(other.token, token);
  } finally {
    await new Promise(resolve => other.server.close(resolve));
  }
});

test('验证导出格式、唯一 ID、列和行，拒绝无效数据', () => {
  assert.throws(() => parseSnapshot('{'));
  assert.throws(() => parseSnapshot('{"format":"other","datasets":[]}'));
  for (const change of [{ id: '../a' }, { id: '1test' }, { id: 'x_y' },
    { columns: [] }, { columns: ['a', 'a'] }, { rows: [[]] }, { rows: [{ 星期: {} }] },
    { capturedAt: '?' }, { label: '' }]) {
    assert.throws(() => parseSnapshot(JSON.stringify({ ...example, datasets: [{ ...first, ...change }] })));
  }
  assert.throws(() => parseSnapshot(JSON.stringify({ ...example, datasets: [first, first] })));
});

test('清单只返回元数据，响应禁止缓存和跨域读取', async () => {
  const { status, data, headers } = await send(list);
  assert.equal(status, 200);
  const { rows, note, ...meta } = first;
  assert.deepEqual(data, { format: example.format, datasets: [{ ...meta, rowCount: rows.length }] });
  assert.equal(headers['cache-control'], 'no-store');
  assert.equal(headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal(headers['access-control-allow-origin'], undefined);
});

test('读取数据只返回声明的列，可用中文和全角字符检索、分页', async () => {
  const { data } = await send(table);
  assert.deepEqual(data.rows, first.rows);
  assert.equal(data.limit, 100);
  assert.equal(data.offset, 0);
  const page = (await send(table + '?q=' + encodeURIComponent('电路') + '&offset=1&limit=1')).data;
  assert.equal(page.rowCount, 3);
  assert.equal(page.total, 2);
  assert.deepEqual(page.rows, [first.rows[2]]);
  assert.equal((await send(table + '?q=' + encodeURIComponent('ａ１０'))).data.total, 2);
  assert.equal((await send(table + '?q=excluded')).data.total, 0);
  assert.deepEqual((await send(table + '?offset=9')).data.rows, []);
});

test('缺少、伪造、在查询串传递或重复提交的凭据均无效', async () => {
  for (const headers of [{}, { authorization: 'Bearer ' + '0'.repeat(64) },
    { authorization: [auth.authorization, auth.authorization] }]) {
    assert.equal((await send(list, headers)).status, 401);
  }
  assert.equal((await send(list + '?token=' + token, {})).status, 401);
});

test('拒绝错误主机、跨站来源与同站跨端口请求', async () => {
  for (const extra of [{ host: 'localhost:' + server.address().port }, { host: '127.0.0.1:1' },
    { origin: 'null' }, { origin: 'https://example.invalid' }, { origin: 'http://127.0.0.1:1' },
    { referer: 'https://example.invalid/' }, { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' }]) {
    const response = await send(list, { ...auth, ...extra });
    assert.equal(response.status, 403);
    assert.equal(response.headers['access-control-allow-origin'], undefined);
  }
});

test('只允许 GET 和已知数据集路径', async () => {
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS', 'HEAD']) {
    assert.equal((await send(table, auth, method)).status, 405);
  }
  for (const path of ['/', list + '/unknown', table + '/..', list + '/..%2Fexample.json']) {
    assert.equal((await send(path)).status, 404);
  }
});

test('拒绝重复、超限及未定义的查询参数', async () => {
  for (const param of ['q=x&q=y', 'limit=0', 'limit=501', 'limit=2.1', 'offset=-1', 'offset=1e5',
    'offset=9007199254740992', 'q=' + 'a'.repeat(257), 'path=example.json']) {
    assert.equal((await send(table + '?' + param)).status, 400);
  }
  assert.equal((await send(list + '?q=x')).status, 400);
});
