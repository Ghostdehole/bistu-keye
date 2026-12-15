import { readFile } from 'node:fs/promises';
import { parseSnapshot, startServer } from './api.mjs';

try {
  if (process.argv.length !== 3) throw new Error('用法：node server.mjs "导出的文件.json"');
  const sets = parseSnapshot(await readFile(process.argv[2], 'utf8'));
  const { url, token } = await startServer(sets);
  console.log('已读取 ' + sets.size + ' 个数据集。仅供本机查询。按 Ctrl+C 停止。');
  console.log('地址  ' + url);
  console.log('令牌  ' + token);
  console.log('请勿转发令牌或终端截图。');
} catch (error) {
  console.error('启动失败。' + error.message);
  process.exitCode = 1;
}
