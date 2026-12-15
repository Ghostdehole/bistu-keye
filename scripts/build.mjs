import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const read = name => readFileSync(new URL('../extension/' + name, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

export function buildHtml() {
  const hashes = [];
  const html = read('index.html')
    .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + read('style.css') + '</style>')
    .replace(/<script src="([a-z]+\.js)"><\/script>/g, (_, name) => {
      if (['reader.js','sync.js'].includes(name)) return '';
      const body = read(name);
      if (/<\/script/i.test(body)) throw new Error('Unexpected closing tag in ' + name);
      hashes.push("'sha256-" + createHash('sha256').update(body).digest('base64') + "'");
      return '<script>' + body + '</script>';
    });
  const policy = "default-src 'none'; connect-src 'none'; script-src " + hashes.join(' ') +
    "; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
  return html.replace('<title>', '<meta http-equiv="Content-Security-Policy" content="' + policy + '">\n<title>');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = new URL('../dist/', import.meta.url);
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL('keye.html', out), buildHtml());
  console.log('Built dist/keye.html');
}
