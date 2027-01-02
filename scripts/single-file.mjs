// Folds dist/ into one self-contained HTML page (used for the private desk test preview).
import { readFileSync, writeFileSync } from 'node:fs';
const read = (p) => readFileSync(`dist/${p.replace('./', '')}`);
const html = readFileSync('dist/index.html', 'utf8')
  .replace(/<script type="module"[^>]*src="([^"]+)"><\/script>/, '')
  .replace(/<link rel="(?:manifest|icon)"[^>]*>\n?/g, '') // separate files the one page cannot carry
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)">/, (_, p) => {
    const css = read(p).toString().replace(/url\((?:\.\/)?([^)]+\.woff2)\)/g, (_m, f) => `url(data:font/woff2;base64,${read(`assets/${f}`).toString('base64')})`);
    return `<style>${css}</style>`;
  })
  .replace(/src="([^"]+\.svg)"/g, (_, p) => `src="data:image/svg+xml;base64,${read(p).toString('base64')}"`);
const src = readFileSync('dist/index.html', 'utf8').match(/<script type="module"[^>]*src="([^"]+)"/)[1];
const js = read(src).toString().replaceAll('</script', '<\\/script');
writeFileSync(process.argv[2], html.replace('</body>', () => `<script type="module">${js}</script></body>`));
