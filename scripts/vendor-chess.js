// Rebuilds chess-visual-assistant/lib/chess.js from the installed chess.js package.
// Content scripts cannot use ES module imports, so chess.js is bundled as a classic
// IIFE script exposing the global `CVAChessJS` (isolated content-script world only).
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const version = require(path.join(root, 'node_modules', 'chess.js', 'package.json')).version;
const outDir = path.join(root, 'chess-visual-assistant', 'lib');

esbuild.buildSync({
  entryPoints: [path.join(root, 'node_modules', 'chess.js', 'dist', 'esm', 'chess.js')],
  bundle: true,
  format: 'iife',
  globalName: 'CVAChessJS',
  legalComments: 'inline',
  banner: { js: `/*! chess.js ${version} (BSD-2-Clause, see chess.js.LICENSE.txt) - vendored IIFE build exposing global CVAChessJS */` },
  outfile: path.join(outDir, 'chess.js')
});
fs.copyFileSync(path.join(root, 'node_modules', 'chess.js', 'LICENSE'), path.join(outDir, 'chess.js.LICENSE.txt'));
console.log(`Vendored chess.js ${version} -> ${path.relative(root, path.join(outDir, 'chess.js'))}`);
