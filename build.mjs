// Builds docs/index.html — one self-contained file: the game, three.js (bundled) and the PG Display / PG Text font.
// The result makes no network requests, so it runs from GitHub Pages, any static host, or straight from disk.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const shell = readFileSync('src/shell.html', 'utf8');
const game = readFileSync('src/game.js', 'utf8').replace('/*FONT_JSON*/null', () => readFileSync('src/font3d.json', 'utf8'));

const res = await build({
  stdin: { contents: game, resolveDir: 'src', sourcefile: 'game.js', loader: 'js' },
  bundle: true, format: 'esm', minify: true, target: 'es2020', legalComments: 'inline', write: false, logLevel: 'warning',
});
const bundle = res.outputFiles[0].text.replaceAll('</script', '<\\/script');

const faces = [['PGDisplay', '500', 'display-500'], ['PGDisplay', '700', 'display-700'], ['PGDisplay', '900', 'display-900'], ['PGText', '500', 'text-500'], ['PGText', '700', 'text-700']];
const fonts = JSON.stringify(faces.map(([family, weight, file]) => [family, weight, readFileSync(`fonts/pg-${file}.woff2`).toString('base64')]));

for (const mark of ['/*FONTS*/[]', '/*GAME_JS*/']) if (shell.split(mark).length !== 2) throw new Error(`src/shell.html must contain ${mark} exactly once`);
const html = shell.replace('/*FONTS*/[]', () => fonts).replace('/*GAME_JS*/', () => bundle);

mkdirSync('docs', { recursive: true });
writeFileSync('docs/index.html', html);
console.log(`docs/index.html  ${(html.length / 1024).toFixed(0)} KB`);
