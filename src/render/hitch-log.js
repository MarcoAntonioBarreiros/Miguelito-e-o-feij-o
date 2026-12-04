// Registrador de engasgos (?engasgo=1)
// ====================================
//
// Um engasgo e um quadro que demorou demais. Este modulo nao tenta adivinhar
// a causa: grava, para cada quadro acima do limiar, O QUE estava acontecendo —
// quanto custou a simulacao e quanto o desenho, se o Miguelito estava no ar e
// ha quanto tempo saltou, quantas particulas havia, se entrou folha nova na
// GPU, que sons dispararam no quadro, e se o navegador registrou uma tarefa
// longa (coleta de lixo, decodificacao) fora do nosso codigo. O painel mostra
// os ultimos registros e um botao copia tudo como texto para colar na conversa.
//
// Sem `?engasgo=1` nada disto existe: `createHitchLog` devolve um objeto cujos
// metodos sao vazios.

const LIMIT_MS = 50;
const KEEP = 14;

export function readHitchPreference(locationLike) {
  try { return new URLSearchParams(locationLike?.search || '').get('engasgo') === '1'; } catch (_) { return false; }
}

export function createHitchLog({ enabled = false, thresholdMs = LIMIT_MS } = {}) {
  if (!enabled || typeof document === 'undefined') {
    const noop = () => {};
    return { enabled: false, begin: noop, mark: noop, end: noop, note: noop, entries: [] };
  }
  const entries = [];
  const notes = [];          // anotacoes do quadro corrente (sons, folhas novas)
  let longTasks = [];        // tarefas longas vistas pelo navegador desde o ultimo quadro
  let t0 = 0, last = 0;
  let marks = {};
  let lastJumpAt = null;
  let prevOnGround = true;
  let frames = 0;

  try {
    const obs = new PerformanceObserver(list => { for (const e of list.getEntries()) longTasks.push(Math.round(e.duration)); });
    obs.observe({ entryTypes: ['longtask'] });
  } catch (_) { /* sem longtask neste navegador */ }

  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;max-width:46vw;max-height:46vh;overflow:auto;'
    + 'background:rgba(10,14,18,.86);color:#d9f0c8;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;'
    + 'padding:8px 10px;border:1px solid rgba(180,255,150,.35);border-radius:8px;white-space:pre-wrap;pointer-events:auto';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;gap:8px;align-items:center;margin-bottom:6px';
  const title = document.createElement('b');
  title.textContent = `engasgos (> ${thresholdMs} ms)`;
  const copy = document.createElement('button');
  copy.textContent = 'copiar';
  copy.style.cssText = 'font:inherit;padding:2px 8px;border-radius:6px;border:1px solid #9fd36a;background:#20321a;color:#d9f0c8;cursor:pointer';
  copy.onclick = () => {
    const text = render(true);
    (navigator.clipboard?.writeText(text) || Promise.reject()).then(() => { copy.textContent = 'copiado'; setTimeout(() => { copy.textContent = 'copiar'; }, 1200); }).catch(() => { window.prompt('copie:', text); });
  };
  const clear = document.createElement('button');
  clear.textContent = 'limpar';
  clear.style.cssText = copy.style.cssText;
  clear.onclick = () => { entries.length = 0; body.textContent = '(nenhum)'; };
  head.append(title, copy, clear);
  const body = document.createElement('div');
  body.textContent = '(nenhum ainda)';
  panel.append(head, body);
  document.body.appendChild(panel);

  function render(full = false) {
    const list = full ? entries : entries.slice(-KEEP);
    const lines = list.map(e => (
      `#${e.frame} t=${e.time}s total ${e.total}ms = sim ${e.sim} + desenho ${e.render} + resto ${e.rest}`
      + ` | ${e.air ? 'NO AR' : 'chao'} vy ${e.vy}${e.sinceJump !== null ? ` salto ha ${e.sinceJump}s` : ''}`
      + ` | part ${e.particles} exsud.brotando ${e.budding} | folhas GPU ${e.sheets}${e.newSheets ? ` (+${e.newSheets})` : ''}`
      + ` | heap ${e.heap}${e.longTasks.length ? ` | tarefas longas ${e.longTasks.join('/')}ms` : ''}`
      + (e.notes.length ? ` | ${e.notes.join(', ')}` : '')
    ));
    const text = `${navigator.userAgent}\n${lines.join('\n') || '(nenhum)'}`;
    if (!full) body.textContent = lines.join('\n') || '(nenhum ainda)';
    return text;
  }

  let lastSheets = -1;
  let lastHeap = 0;
  return {
    enabled: true,
    entries,
    begin() {
      frames++;
      t0 = last = performance.now();
      marks = {};
      notes.length = 0;
    },
    // fecha o trecho `name` (do ultimo mark/begin ate agora)
    mark(name) {
      const now = performance.now();
      marks[name] = (marks[name] || 0) + (now - last);
      last = now;
    },
    // anotacao livre do quadro (som disparado, folha nova...)
    note(text) { if (notes.length < 8) notes.push(text); },
    end(ctx = {}) {
      const now = performance.now();
      const total = now - t0;
      const state = ctx.state;
      const player = state?.player;
      const onGround = player ? Boolean(player.onGround) : true;
      if (prevOnGround && !onGround && player && player.vy < -100) lastJumpAt = state.time;
      prevOnGround = onGround;
      const sheets = ctx.sheets ?? -1;
      const newSheets = lastSheets >= 0 && sheets > lastSheets ? sheets - lastSheets : 0;
      lastSheets = sheets;
      const heapNow = performance.memory?.usedJSHeapSize ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
      const heap = heapNow === null ? '?' : `${heapNow}MB${lastHeap && heapNow < lastHeap - 4 ? ' (GC)' : ''}`;
      if (heapNow !== null) lastHeap = heapNow;
      const tasks = longTasks; longTasks = [];
      if (total < thresholdMs) return;
      const simMs = Math.round(marks.sim || 0), renderMs = Math.round(marks.render || 0);
      entries.push({
        frame: frames, time: state ? Number(state.time).toFixed(2) : '?', total: Math.round(total), sim: simMs, render: renderMs,
        rest: Math.max(0, Math.round(total) - simMs - renderMs),
        air: !onGround, vy: player ? Math.round(player.vy) : 0,
        sinceJump: lastJumpAt !== null && state ? Number(state.time - lastJumpAt).toFixed(2) : null,
        particles: ctx.particles ?? 0, budding: ctx.budding ?? 0, sheets, newSheets, heap, longTasks: tasks, notes: notes.slice(),
      });
      if (entries.length > 400) entries.splice(0, entries.length - 400);
      render(false);
    },
  };
}
