const { buildSync } = require('esbuild');
const { runInThisContext } = require('node:vm');

// Bundle the real TypeScript entry point, substituting only the editor API.
module.exports = function load(entry, vscode) {
  const [output] = buildSync({
    entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs',
    external: ['vscode'], write: false
  }).outputFiles;
  const mod = { exports: {} };
  const init = runInThisContext('(function(module,exports,require){' + output.text + '\n})');
  init(mod, mod.exports, id => id === 'vscode' ? vscode : require(id));
  return mod.exports;
};
