import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { buildHtml } from './build.mjs';
import data from '../extension/data.js';
import { parseSnapshot } from '../local-api/api.mjs';

const read = name => readFileSync(new URL('../extension/' + name, import.meta.url),'utf8');

test('离线文件不加载外部脚本、扩展读取器或远程资源', () => {
  const html = buildHtml();
  assert.ok(!/<script\s+src=|<link\s+rel="stylesheet"|function readBistuView|const KeyeSync/.test(html));
  assert.ok(html.includes("connect-src 'none'"));
  const scripts = [...html.matchAll(/<script>([\s\S]+?)<\/script>/g)];
  assert.equal(scripts.length,3);
  for (const [,source] of scripts) {
    assert.ok(html.includes("'sha256-" + createHash('sha256').update(source).digest('base64') + "'"));
  }
});

test('扩展只声明临时标签页和脚本权限', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.manifest_version,3);
  assert.deepEqual(manifest.permissions.sort(),['activeTab','scripting']);
  assert.ok(!manifest.host_permissions && !manifest.content_scripts);
  assert.deepEqual(manifest.optional_host_permissions,['https://jwxt.bistu.edu.cn/*']);
  assert.ok(manifest.content_security_policy.extension_pages.includes("connect-src 'none'"));
});

test('虚构示例包含八类记录，支持页面导入和本机 API', () => {
  const datasets = runInNewContext(read('sample.js') + '\nexampleDatasets()');
  const json = JSON.stringify({format:'bistu-local-v1',datasets});
  assert.equal(data.parseJSON(json).length,8);
  assert.equal(parseSnapshot(json).size,8);
  for (const item of datasets) {
    assert.ok(item.note.startsWith('虚构示例'));
    assert.equal(data.parseTable(data.toCSV(item),item.id,item.label).rows.length,item.rows.length);
  }
});
