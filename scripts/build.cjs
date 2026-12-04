const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const modules = new Map();
const tutorialStylesPath = path.join(root, 'src', 'procgen', 'tutorial-overlay.css');

const importPattern = /^\s*import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]\s*;\s*$/gm;
const moduleScriptPattern = /<script\b(?=[^>]*\btype=["']module["'])[^>]*\bsrc=["']([^"']+)["'][^>]*><\/script>/gi;

function moduleId(file) {
  return path.relative(root, file).replaceAll(path.sep, '/');
}

function resolveImport(fromFile, request) {
  const cleanRequest = request.split(/[?#]/, 1)[0];
  if (!cleanRequest.startsWith('.')) {
    throw new Error(`Only local module imports are supported: ${request} in ${moduleId(fromFile)}`);
  }
  const resolved = path.resolve(path.dirname(fromFile), cleanRequest);
  return path.extname(resolved) ? resolved : `${resolved}.js`;
}

function parseImports(file, source) {
  return [...source.matchAll(importPattern)].map(match => ({
    bindings: match[1].split(',').map(name => name.trim()).filter(Boolean),
    file: resolveImport(file, match[2]),
  }));
}

// Ciclos de import quebram o bundle em silencio: `import { X }` vira
// `const { X } = __require(...)`, lido no momento em que o modulo roda, e um
// modulo no meio do proprio ciclo ainda nao publicou nada (Object.assign no
// fim). Em vez de X virar undefined em producao, o build falha aqui e aponta o
// ciclo.
const collecting = [];

function collectModule(file) {
  const normalized = path.normalize(file);
  if (modules.has(normalized)) {
    const start = collecting.indexOf(normalized);
    if (start !== -1) {
      const cycle = [...collecting.slice(start), normalized].map(moduleId).join(' -> ');
      throw new Error(`Import cycle (unsupported by the bundler): ${cycle}`);
    }
    return;
  }
  if (!fs.existsSync(normalized)) throw new Error(`Imported module not found: ${normalized}`);

  const source = fs.readFileSync(normalized, 'utf8').replace(/\r\n/g, '\n');
  const imports = parseImports(normalized, source);
  modules.set(normalized, { source, imports });
  collecting.push(normalized);
  for (const dependency of imports) collectModule(dependency.file);
  collecting.pop();
}

function transformModule(file, record) {
  const exportedNames = [];
  let source = record.source.replace(importPattern, (_statement, bindings, request) => {
    const dependency = resolveImport(file, request);
    const names = bindings.split(',').map(name => name.trim()).filter(Boolean).join(', ');
    return `const { ${names} } = __require(${JSON.stringify(moduleId(dependency))});`;
  });

  source = source.replace(/^export\s+(function|const)\s+([A-Za-z_$][\w$]*)/gm, (_match, kind, name) => {
    exportedNames.push(name);
    return `${kind} ${name}`;
  });

  if (/^\s*(?:import|export)\b/m.test(source)) {
    throw new Error(`Unsupported module syntax remains in ${moduleId(file)}`);
  }

  const publish = exportedNames.length
    ? `\nObject.assign(__exports, { ${[...new Set(exportedNames)].join(', ')} });`
    : '';
  return `${source.trim()}${publish}`.replace(/[ \t]+$/gm, '');
}

function createBundle(entries) {
  modules.clear();
  for (const entry of entries) collectModule(entry);

  const definitions = [...modules.entries()].map(([file, record]) => {
    const id = moduleId(file);
    return `${JSON.stringify(id)}: (__exports, __require) => {\n${transformModule(file, record)}\n}`;
  });
  const start = entries.map(entry => `__require(${JSON.stringify(moduleId(entry))});`).join('\n');

  return `(() => {
'use strict';
const __modules = {
${definitions.join(',\n')}
};
const __cache = Object.create(null);
function __require(id) {
  if (__cache[id]) return __cache[id];
  const factory = __modules[id];
  if (!factory) throw new Error('Bundled module not found: ' + id);
  const exports = {};
  __cache[id] = exports;
  factory(exports, __require);
  return exports;
}
${start}
})();`;
}

function inlineRuntimeStyles(html) {
  if (!fs.existsSync(tutorialStylesPath)) {
    throw new Error(`Tutorial stylesheet not found: ${tutorialStylesPath}`);
  }
  if (!/<\/head>/i.test(html)) {
    throw new Error('The standalone document must contain a closing </head> tag');
  }

  const tutorialStyles = fs.readFileSync(tutorialStylesPath, 'utf8');
  if (/<\/style/i.test(tutorialStyles)) {
    throw new Error('Tutorial stylesheet contains an unsafe </style sequence');
  }
  return html.replace(
    /<\/head>/i,
    `<style data-tutorial-styles>\n${tutorialStyles.trim()}\n</style>\n</head>`,
  );
}

// Carimbo de build. Sem ele não havia como saber, DENTRO do jogo, qual versão
// estava publicada — e mais de uma sessão de playtest se perdeu comparando um
// print com o commit errado. Vai para o painel de debug (Tab).
function buildStamp() {
  const read = command => {
    try {
      return require('node:child_process')
        .execSync(command, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] })
        .toString().trim();
    } catch (_) {
      return '';
    }
  };
  return {
    commit: read('git rev-parse --short HEAD') || 'desconhecido',
    subject: read('git log -1 --format=%s').slice(0, 72) || '',
    builtAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
  };
}

function build() {
  const htmlPath = path.join(root, 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const moduleScripts = [...html.matchAll(moduleScriptPattern)];
  if (moduleScripts.length === 0) {
    throw new Error(`No module script entries found in ${htmlPath}`);
  }

  const entries = moduleScripts.map(match => resolveImport(htmlPath, match[1]));
  // Efeitos 2,5D: o renderizador WebGL nao entra no HTML (seria baixado por
  // todos). Vai como modulos ES separados em dist/vfx-25d/ e o jogo publicado
  // o importa sob demanda, relativo a pagina.
  const VFX_IMPORT_DEV = "import('../../experimental/2_5d/gl/renderer-25d.js')";
  const VFX_IMPORT_DIST = "import('./vfx-25d/gl/renderer-25d.js')";
  let rawBundle = createBundle(entries);
  if (!rawBundle.includes(VFX_IMPORT_DEV)) {
    throw new Error('Importacao dos Efeitos 2,5D nao encontrada no bundle (app.js mudou?)');
  }
  rawBundle = rawBundle.replace(VFX_IMPORT_DEV, VFX_IMPORT_DIST);
  const bundle = rawBundle.replace(/<\/script/gi, '<\\/script');
  const stamp = JSON.stringify(buildStamp()).replace(/<\/script/gi, '<\\/script');
  let inserted = false;
  const bundledHtml = html.replace(moduleScriptPattern, () => {
    if (inserted) return '';
    inserted = true;
    return `<script>\nwindow.__BEANS_BUILD__ = ${stamp};\n${bundle}\n</script>`;
  });
  const standalone = inlineRuntimeStyles(bundledHtml).replace(/[ \t]+$/gm, '');

  fs.mkdirSync(dist, { recursive: true });
  const outIndex = path.join(dist, 'index.html');
  const outNamed = path.join(dist, 'beans_living_soil_prototype_vertical_v3.html');
  fs.writeFileSync(outIndex, standalone, 'utf8');
  fs.writeFileSync(outNamed, standalone, 'utf8');
  console.log(`Built ${path.relative(root, outIndex)} and ${path.relative(root, outNamed)}`);
  console.log(`Bundled ${modules.size} modules from ${entries.map(moduleId).join(', ')}`);
  
  const vfxSource = path.join(root, 'experimental', '2_5d');
  const vfxDist = path.join(dist, 'vfx-25d');
  fs.rmSync(vfxDist, { recursive: true, force: true });
  for (const sub of ['gl', 'vendor']) {
    fs.cpSync(path.join(vfxSource, sub), path.join(vfxDist, sub), { recursive: true });
  }
  console.log('Copied 2,5D effects to dist/vfx-25d');
  // Guarda: os modulos do 2,5D sao servidos soltos, sem src/ ao lado (o jogo
  // vai embutido no HTML). Um import que saia de vfx-25d/ funciona na pasta
  // local e da 404 no site — e um modulo ES com import quebrado nao carrega,
  // o que apaga o 2,5D inteiro em silencio. Melhor o build falhar aqui.
  const importPattern = /(?:import|export)\s*(?:[^'"`;]*?\s*from\s*)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  const listJs = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listJs(full) : (entry.name.endsWith('.js') ? [full] : []);
  });
  const escaped = [];
  for (const file of listJs(vfxDist)) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(importPattern)) {
      const spec = match[1] || match[2];
      if (!spec.startsWith('.') && !spec.startsWith('/')) continue; // pacote/URL: nao e caminho do site
      const target = spec.startsWith('/') ? spec : path.resolve(path.dirname(file), spec);
      if (spec.startsWith('/') || !target.startsWith(vfxDist + path.sep)) {
        escaped.push(`${path.relative(root, file)} -> ${spec}`);
      }
    }
  }
  if (escaped.length) {
    throw new Error('Efeitos 2,5D importam de fora de vfx-25d/ (quebra no site publicado; passe pelo createRenderer25D):\n  ' + escaped.join('\n  '));
  }

  const assetsDir = path.join(root, 'assets');
  const distAssetsDir = path.join(dist, 'assets');
  if (fs.existsSync(assetsDir)) {
    fs.cpSync(assetsDir, distAssetsDir, { recursive: true });
    console.log(`Copied assets to dist/assets`);
  }
}

build();
