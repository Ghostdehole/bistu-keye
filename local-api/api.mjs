import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.trim().length > 0;
const fold = value => String(value ?? '').normalize('NFKC').toLowerCase();

// 只保留导出文件显式声明的列，不返回多余的属性。
export function parseSnapshot(text) {
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('无法解析 JSON，请检查导出文件是否完整、编码是否为 UTF-8。');
  }
  if (data?.format !== 'bistu-local-v1' || !Array.isArray(data.datasets)) {
    throw new Error('仅支持教务助手导出的 bistu-local-v1 文件。');
  }
  const sets = new Map();
  for (const [index, dataset] of data.datasets.entries()) {
    const { id, label, capturedAt, columns, rows } = dataset ?? {};
    const check = (pass, message) => {
      if (!pass) throw new Error('第 ' + (index + 1) + ' 个数据集' + message);
    };
    check(typeof id === 'string' && /^[a-z][a-zA-Z0-9-]*$/.test(id), '的 id 格式无效。');
    check(!sets.has(id), '的 id 重复。');
    check(isText(label) && isText(capturedAt) && Number.isFinite(Date.parse(capturedAt)),
      '缺少有效名称或采集时间。');
    check(Array.isArray(columns) && columns.length && columns.every(isText)
      && new Set(columns).size === columns.length, '的列名为空或重复。');
    check(Array.isArray(rows), '缺少行数组。');
    const records = rows.map((row, i) => {
      check(isObject(row), '的第 ' + (i + 1) + ' 行格式无效。');
      return Object.fromEntries(columns.map(column => {
        const value = Object.hasOwn(row, column) ? row[column] : null;
        check(value === null || typeof value === 'string' || typeof value === 'boolean'
          || Number.isFinite(value), '的第 ' + (i + 1) + ' 行包含无效单元格。');
        return [column, value];
      }));
    });
    sets.set(id, { meta: { id, label, capturedAt, columns, rowCount: records.length }, records });
  }
  return sets;
}

function queryDataset(dataset, params) {
  const allowed = ['q', 'offset', 'limit'];
  if ([...params.keys()].some(key => !allowed.includes(key) || params.getAll(key).length > 1)) return null;
  const q = params.get('q') ?? '';
  const integer = value => /^\d+$/.test(value) ? Number(value) : NaN;
  const limit = integer(params.get('limit') ?? '100');
  const offset = integer(params.get('offset') ?? '0');
  if (q.length > 256 || !Number.isInteger(limit) || limit < 1 || limit > 500 ||
      !Number.isSafeInteger(offset)) return null;

  const { meta, records } = dataset;
  const term = fold(q.trim());
  const matches = term ? records.filter(row => meta.columns.some(key => fold(row[key]).includes(term))) : records;
  return { ...meta, total: matches.length, offset, limit, rows: matches.slice(offset, offset + limit) };
}

export async function startServer(sets) {
  const token = randomBytes(32).toString('hex');
  const expected = Buffer.from('Bearer ' + token);
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const reply = (status, body) => {
      res.writeHead(status);
      res.end(JSON.stringify(body));
    };
    const host = '127.0.0.1:' + req.socket.localPort;
    const { headers, headersDistinct } = req;
    if (headersDistinct.host?.length !== 1 || headers.host !== host ||
        (headersDistinct.origin ?? []).some(value => value !== 'http://' + host) ||
        (headersDistinct.referer ?? []).some(value => !value.startsWith('http://' + host + '/')) ||
        (headersDistinct['sec-fetch-site'] ?? []).some(value => !['same-origin', 'none'].includes(value))) {
      return reply(403, { error: 'forbidden' });
    }
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return reply(405, { error: 'get_only' });
    }
    const supplied = Buffer.from(headers.authorization ?? '');
    if (headersDistinct.authorization?.length !== 1 || supplied.length !== expected.length ||
        !timingSafeEqual(supplied, expected)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      return reply(401, { error: 'unauthorized' });
    }
    const split = req.url.indexOf('?');
    const path = split < 0 ? req.url : req.url.slice(0, split);
    const params = new URLSearchParams(split < 0 ? '' : req.url.slice(split + 1));
    if (path === '/v1/datasets') {
      if (params.toString()) return reply(400, { error: 'invalid_query' });
      return reply(200, { format: 'bistu-local-v1', datasets: Array.from(sets.values(), d => d.meta) });
    }
    const id = /^\/v1\/datasets\/([a-z][a-zA-Z0-9-]*)$/.exec(path)?.[1];
    const dataset = sets.get(id);
    if (!dataset) return reply(404, { error: 'not_found' });
    const result = queryDataset(dataset, params);
    return result ? reply(200, result) : reply(400, { error: 'invalid_query' });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { server, token, url: 'http://127.0.0.1:' + server.address().port };
}
