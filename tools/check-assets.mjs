// Verify local documentation references and the static dependencies of both pages.
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const refs = new Map();
function reference(source, url) {
  if (!url || /^(?:#|[a-z]+:|\/\/)/i.test(url)) return;
  const local = url.startsWith('/') ? 'public' + url : url;
  const target = new URL(local, root);
  if (!target.href.startsWith(root.href)) throw Error('Outside repository: ' + url);
  refs.set(fileURLToPath(target),source);
}
for (const source of ['README.md','index.html','play/index.html','src/style.css','game/style.css']) {
  const text = await readFile(new URL(source, root), 'utf8');
  if (source.endsWith('.css')) {
    for (const [, url] of text.matchAll(/url\(['"]?(\/[^'")]+)['"]?\)/g)) reference(source,url);
  } else if (source.endsWith('.html')) {
    for (const [, url] of text.matchAll(/(?:src|poster|href)="(\/[^"]+)"/g)) {
      if (/^\/(?:game|src)\//.test(url)) reference(source,url.slice(1));
      else if (!url.startsWith('/play/')) reference(source,url);
    }
  } else {
    for (const [, url] of text.matchAll(/(?:src|href)="([^"]+)"/g)) reference(source,url);
    for (const [, url] of text.matchAll(/\]\(([^)]+)\)/g)) reference(source,url);
    for (const [img] of text.matchAll(/<img\b[^>]+>/gi))
      if (!/\balt="[^"]+"/.test(img)) throw Error('Missing description: ' + img);
  }
}
for (const [file,source] of refs) {
  const info = await stat(file).catch(()=>null);
  if (!info || (info.isFile() && !info.size)) {
    process.exitCode = 1;
    console.error(source, 'missing or empty asset', file);
  }
}
console.log('Checked',refs.size,'local references');
