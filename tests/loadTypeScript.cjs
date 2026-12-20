const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { dirname, resolve } = require('node:path');
const { compileFunction } = require('node:vm');
const ts = require('typescript');

const root = dirname(require.resolve('../package.json'));

function loadTypeScript(file, overrides = {}) {
  const filename = resolve(root, file);
  const nativeRequire = createRequire(filename);
  const module = { exports: {} };
  const localRequire = (name) => {
    if (Object.hasOwn(overrides, name)) return overrides[name];
    if (name.endsWith('.json')) return nativeRequire(name);
    if (name.startsWith('@/')) return loadTypeScript(`src/${name.slice(2)}.ts`, overrides);
    if (name.startsWith('.')) return loadTypeScript(resolve(dirname(filename), `${name}.ts`), overrides);
    return nativeRequire(name);
  };
  const source = readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  compileFunction(outputText, ['require', 'module', 'exports'], { filename })(localRequire, module, module.exports);
  return module.exports;
}

module.exports = { loadTypeScript, root };
