// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { BEAN_PLANT_LABEL, drawBeanPlant } from '../bean-plant-visual.js';

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const smooth = t => t * t * (3 - 2 * t);

export function renderPhaseFinaleWorldLayer(ctx, view) {
  return createPainter(view).renderWorldLayer(ctx);
}

export function renderPhaseFinaleOverlay(ctx, view) {
  return createPainter(view).renderOverlay(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, viewport, mode, clock, report, plantState, fieldLevel, collar, endCamera, growth, skyAlpha, cardAlpha, harvest, pops, clouds, fieldArt, fieldHeight, harvesterX, harvesterSize, harvestCut, CLOUD_SPAN, BEAN_PLANT_SCALE, FIELD_ROW } = view;

  function drawSky(ctx, view) {
    if (skyAlpha <= 0.002) return;
    const surface = collar.y;
    if (view.y1 <= surface - 4000) return;
    const top = Math.min(view.y0, surface - 1400);
    ctx.save();
    ctx.globalAlpha *= skyAlpha;

    // SÓ ACIMA DA SUPERFÍCIE. O subsolo continua sendo o cenário real da fase,
    // desenhado pelo renderizador normal — nada aqui repinta plataforma,
    // organismo, partícula, raiz ou jogador.
    ctx.beginPath();
    ctx.rect(view.x0, top, view.x1 - view.x0, surface - top);
    ctx.clip();

    const sky = ctx.createLinearGradient(0, surface - 900, 0, surface);
    sky.addColorStop(0, '#2572b8');
    sky.addColorStop(0.55, '#4ea1e6');
    sky.addColorStop(1, '#99e0f8');
    ctx.fillStyle = sky;
    ctx.fillRect(view.x0, top, view.x1 - view.x0, surface - top);

    const first = Math.floor((view.x0 - 260) / CLOUD_SPAN);
    const last = Math.ceil((view.x1 + 260) / CLOUD_SPAN);
    for (let tile = first; tile <= last; tile++) {
      for (const cloud of clouds) {
        ctx.save();
        ctx.translate(collar.x - CLOUD_SPAN / 2 + cloud.x + tile * CLOUD_SPAN, surface + cloud.y);
        ctx.scale(cloud.scale, cloud.scale);
        ctx.fillStyle = `rgba(255, 255, 255, ${cloud.opacity})`;
        ctx.beginPath();
        ctx.arc(0, 160, 48, 0, Math.PI * 2);
        ctx.arc(38, 142, 38, 0, Math.PI * 2);
        ctx.arc(75, 160, 44, 0, Math.PI * 2);
        ctx.arc(115, 165, 32, 0, Math.PI * 2);
        ctx.arc(38, 172, 30, 0, Math.PI * 2);
        ctx.arc(75, 175, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    const horizon = ctx.createLinearGradient(0, surface - 90, 0, surface);
    horizon.addColorStop(0, 'rgba(255, 255, 255, 0)');
    horizon.addColorStop(1, 'rgba(255, 255, 255, 0.35)');
    ctx.fillStyle = horizon;
    ctx.fillRect(view.x0, surface - 90, view.x1 - view.x0, 90);
    ctx.restore();

    // Crosta: a linha do horizonte, encostada na superfície. Fica fora do clip
    // para fechar a emenda entre céu e subsolo real.
    ctx.save();
    ctx.globalAlpha *= skyAlpha;
    const crust = ctx.createLinearGradient(0, surface - 10, 0, surface + 14);
    crust.addColorStop(0, '#3d1e16');
    crust.addColorStop(0.5, '#23110d');
    crust.addColorStop(1, 'rgba(35, 17, 13, 0)');
    ctx.fillStyle = crust;
    ctx.fillRect(view.x0, surface - 10, view.x1 - view.x0, 24);
    ctx.restore();
  }

  function drawField(ctx, view) {
    if (!fieldArt?.ready || growth <= 0.002) return;
    const rowH = fieldHeight();
    const surface = collar.y;
    const cut = mode === 'done' && report ? (harvest ? Infinity : -Infinity) : harvest ? harvestCut() : -Infinity;
    // o feijoeiro da fase (o boletim) fica num vao proprio, a vista: as
    // fileiras nascem das bordas do vao para fora, com a ponta natural da arte
    const gap = rowH * .7;
    [FIELD_ROW].forEach(row => {
      const texs = fieldArt.levels[fieldLevel] || fieldArt.levels[2];
      if (!texs?.length) return;
      let tex = texs[0];
      const h = rowH * row.height;
      const w = tex.width * h / (tex.height * .9);
      const step = w * .9;
      const base = surface - rowH * row.lift + 2;
      const tiles = [];
      for (let x = collar.x + gap, k = 0; x < view.x1 + w; x += step, k++) tiles.push({ x, k, flip: k % 2 === 1 });
      for (let x = collar.x - gap - w, k = 0; x > view.x0 - w * 2; x -= step, k++) tiles.push({ x, k: -k - 1, flip: k % 2 === 0 });
      for (const tile of tiles) {
        const { x, k } = tile;
        // as variacoes do nivel se alternam ao longo da fileira
        tex = texs[Math.abs(k) % texs.length];
        // cresce do chao, cada pe com um pequeno atraso
        const g = smooth(clamp(growth * 1.25 - (((k % 5) + 5) % 5) * .05));
        if (g <= 0) continue;
        const dh = h * g;
        ctx.save();
        if (row.haze) ctx.globalAlpha *= 1 - row.haze * .5;
        const flip = tile.flip;
        const draw = (sx, sy, sw, sh, dx, dy, dw, dhh) => {
          ctx.save();
          if (flip) { ctx.translate(dx * 2 + dw, 0); ctx.scale(-1, 1); }
          ctx.drawImage(tex, sx, sy, sw, sh, dx, dy, dw, dhh);
          ctx.restore();
        };
        // parte ainda de pe (a direita do corte)
        if (x + w > cut) {
          ctx.save();
          ctx.beginPath(); ctx.rect(Math.max(x, cut), base - dh - 4, x + w - Math.max(x, cut), dh + 8); ctx.clip();
          draw(0, 0, tex.width, tex.height, x, base - dh * .97, w, dh);
          ctx.restore();
        }
        // parte colhida: so a faixa de terra
        if (x < cut) {
          ctx.save();
          ctx.beginPath(); ctx.rect(x, base - h, Math.min(w, cut - x), h + 8); ctx.clip();
          const band = tex.height * .14;
          draw(0, tex.height - band, tex.width, band, x, base - h * .97 + h - h * .14, w, h * .14);
          ctx.restore();
        }
        ctx.restore();
      }
    });
  }

  function drawHarvester(ctx) {
    if (!harvest || mode !== 'harvest' || !fieldArt?.harvester) return;
    const { w, h } = harvesterSize();
    const x = harvesterX();
    const bob = Math.sin(clock * 9) * h * .008;
    ctx.drawImage(fieldArt.harvester, x - w / 2, collar.y - h + 3 + bob, w, h);
  }

  /**
   * Camada de MUNDO da cinemática: superfície, céu e feijoeiro.
   *
   * Entra depois do renderizador normal, dentro da mesma transformação de
   * câmera. Não limpa o canvas e não cobre o subsolo.
   */
  function renderWorldLayer(ctx) {
    if (mode === 'idle' || !collar) return false;
    if (skyAlpha <= 0.002 && growth <= 0.002) return false;
    const zoom = Number(state.cameraZoom) || 1;
    const { width, height } = viewport();
    const view = {
      x0: (state.cameraX || 0),
      x1: (state.cameraX || 0) + width / zoom,
      y0: (state.cameraY || 0),
      y1: (state.cameraY || 0) + height / zoom,
    };

    ctx.save();
    ctx.translate(-(state.cameraX || 0), 0);
    drawSky(ctx, view);
    drawField(ctx, view);
    drawBeanPlant(ctx, {
      collarX: collar.x,
      collarY: collar.y,
      scale: BEAN_PLANT_SCALE,
      plantState,
      growth,
      time: clock,
    });
    drawHarvester(ctx);
    ctx.restore();
    return true;
  }

  /**
   * Cartão de resultado, em coordenadas de TELA — texto não acompanha zoom.
   * Só aparece depois de a planta estar visível, e fica na faixa que o
   * enquadramento reservou para ele, longe da copa.
   */
  function renderOverlay(ctx) {
    if (cardAlpha <= 0.002) return false;
    const { width, height } = viewport();
    const w = Math.min(430, width * 0.7);
    const h = 94;
    const x = (width - w) / 2;
    const y = Math.max(54, height * 0.075);

    ctx.save();
    ctx.globalAlpha = cardAlpha;
    ctx.fillStyle = 'rgba(4, 22, 27, 0.90)';
    ctx.strokeStyle = 'rgba(255, 235, 138, 0.82)';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(255, 235, 138, 0.4)';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, 18);
    else ctx.rect(x, y, w, h);
    ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff5be';
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillText('FASE CONCLUÍDA', x + w / 2, y + 30);
    ctx.fillStyle = '#b9d8d1';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(BEAN_PLANT_LABEL[plantState], x + w / 2, y + 52);
    const numeros = [
      Number.isFinite(report?.score) ? `${report.score}/100 pontos` : '',
      Number.isFinite(report?.coinsEarned)
        ? (harvest ? `colheita +${harvest.shown} moedas` : `+${report.coinsEarned} moedas`) : '',
    ].filter(Boolean);
    if (numeros.length) {
      ctx.fillStyle = '#8fb8b0';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(numeros.join(' · '), x + w / 2, y + 74);
    }
    ctx.textAlign = 'left';
    ctx.restore();
    drawPops(ctx);
    return true;
  }

  // moedas subindo da plataforma de corte, em coordenadas de tela
  function drawPops(ctx) {
    if (!pops.length) return;
    const zoom = Number(state.cameraZoom) || 1;
    const dt = 1 / 60;
    ctx.save();
    for (let i = pops.length - 1; i >= 0; i--) {
      const pop = pops[i];
      pop.life -= dt;
      pop.wy -= 40 * dt / zoom;
      if (pop.life <= 0) { pops.splice(i, 1); continue; }
      const x = (pop.wx - (state.cameraX || 0)) * zoom;
      const y = (pop.wy - (state.cameraY || 0)) * zoom;
      ctx.globalAlpha = Math.min(1, pop.life * 1.6);
      ctx.fillStyle = '#f2b63c'; ctx.strokeStyle = '#b97a17'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = '800 16px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(60,30,5,.7)'; ctx.fillStyle = '#fff6d0';
      ctx.strokeText(`+${pop.value}`, x + 14, y + 6); ctx.fillText(`+${pop.value}`, x + 14, y + 6);
    }
    ctx.restore();
  }

  return { renderWorldLayer, renderOverlay };
}
