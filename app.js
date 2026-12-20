/* WOWNDIOKA — Rise of AnuviZ
   Navegación, online, rankings y addons. */
(() => {
  'use strict';

  // ---------------- CONFIG ----------------
  const CONFIG = {
    realmHost: '181.122.183.191',
    realmPort: 3724,
    registerUrl: 'https://wotlk.mundioca.com/#nav-register',
    launcherUrl: 'https://drive.google.com/file/d/1xiKhSbX1BZWINmm3CFBQbNt63bkZnahc/view?usp=sharing',
    clientUrl: 'https://drive.google.com/file/d/1L957WaEcb8s2B1NZJfMa8r00fuhq253n/view?usp=sharing',
    // Endpoint público opcional (JSON). Si tu web/registro expone el estado, ponelo acá.
    // Formato esperado (flexible): { online: true, players: [{name,level,race,class,zone}], count: N }
    // También acepta arrays simples o {characters:[...]}.
    statusUrl: '', // ej: 'https://wotlk.mundioca.com/api/online'
    // Endpoints opcionales de rankings (mismo dominio recomendado para evitar CORS).
    rankings: {
      level: '', // ej: 'https://wotlk.mundioca.com/api/rankings/level'
      gold:  '',
      pvp:   '',
      pve:   ''
    }
  };

  // ---------------- NAVEGACIÓN (tabs) ----------------
  const navLinks = Array.from(document.querySelectorAll('[data-tab]'));
  const panels = Array.from(document.querySelectorAll('[data-panel]'));
  const navToggle = document.getElementById('navToggle');
  const mainNav = document.getElementById('mainNav');

  function showTab(name, pushHash = true) {
    const target = panels.some(p => p.dataset.panel === name) ? name : 'inicio';
    panels.forEach(p => p.classList.toggle('active', p.dataset.panel === target));
    navLinks.forEach(a => {
      if (a.classList.contains('nav-link')) {
        a.classList.toggle('active', a.dataset.tab === target);
      }
    });
    if (pushHash) {
      const hash = '#' + target;
      if (location.hash !== hash) history.replaceState(null, '', hash);
    }
    // cerrar menú móvil
    mainNav.classList.remove('open');
    navToggle.setAttribute('aria-expanded', 'false');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // carga perezosa
    if (target === 'online') loadOnline();
    if (target === 'rankings') loadRanking(currentRank);
  }

  navLinks.forEach(a => {
    a.addEventListener('click', (e) => {
      const tab = a.dataset.tab;
      if (!tab) return;
      // si es un ancla interna, manejamos nosotros
      if (a.getAttribute('href') && a.getAttribute('href').startsWith('#')) {
        e.preventDefault();
        showTab(tab);
      }
    });
  });

  navToggle.addEventListener('click', () => {
    const open = mainNav.classList.toggle('open');
    navToggle.setAttribute('aria-expanded', String(open));
  });

  window.addEventListener('hashchange', () => {
    const name = (location.hash || '#inicio').replace('#', '');
    showTab(name, false);
  });

  // ---------------- UTIL ----------------
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function fmtNum(n) {
    const v = Number(n);
    return Number.isFinite(v) ? v.toLocaleString('es-AR') : esc(n);
  }
  function timeNow() {
    return new Date().toLocaleString('es-AR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  }
  async function fetchJson(url, timeoutMs = 8000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { 'Accept': 'application/json' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally {
      clearTimeout(t);
    }
  }

  // ---------------- REALMLIST COPIAR ----------------
  const copyBtn = document.getElementById('copyRealmlist');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const txt = document.getElementById('realmlistText').textContent.trim();
      try {
        await navigator.clipboard.writeText(txt);
        copyBtn.textContent = '¡Copiado!';
      } catch {
        // fallback
        const ta = document.createElement('textarea');
        ta.value = txt; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); copyBtn.textContent = '¡Copiado!'; } catch {}
        ta.remove();
      }
      setTimeout(() => { copyBtn.textContent = 'Copiar'; }, 1600);
    });
  }

  // ---------------- ONLINE ----------------
  const onlineBody = document.getElementById('onlineBody');
  const onlineCount = document.getElementById('onlineCount');
  const onlineUpdated = document.getElementById('onlineUpdated');
  const realmStatus = document.getElementById('realmStatus');
  const refreshOnline = document.getElementById('refreshOnline');
  let onlineLoaded = false;

  function setStatus(ok, text) {
    realmStatus.textContent = text;
    realmStatus.className = 'stat-v ' + (ok ? 'status-ok' : (ok === false ? 'status-off' : ''));
  }

  function renderOnline(list, ok) {
    if (!Array.isArray(list) || list.length === 0) {
      onlineBody.innerHTML = '<tr><td colspan="5" class="empty">' +
        (CONFIG.statusUrl
          ? 'No hay jugadores conectados por ahora (o no se pudo leer la lista).'
          : 'El listado en vivo todavía no está conectado a la web. El reino está en <strong>181.122.183.191:3724</strong>.') +
        '</td></tr>';
      onlineCount.textContent = ok ? '0' : '—';
      return;
    }
    onlineBody.innerHTML = list.map(p => {
      const name = p.name || p.character || p.char || '—';
      const level = p.level ?? p.lvl ?? '—';
      const race = p.race || p.raceName || '—';
      const cls = p.class || p.className || p.cls || '—';
      const zone = p.zone || p.map || p.area || '—';
      return `<tr><td>${esc(name)}</td><td>${esc(level)}</td><td>${esc(race)}</td><td>${esc(cls)}</td><td>${esc(zone)}</td></tr>`;
    }).join('');
    onlineCount.textContent = String(list.length);
  }

  async function loadOnline(force) {
    if (onlineLoaded && !force) return;
    onlineLoaded = true;
    setStatus(null, 'Consultando…');
    onlineBody.innerHTML = '<tr><td colspan="5" class="empty">Cargando jugadores…</td></tr>';

    // Si hay endpoint configurado, lo usamos.
    if (CONFIG.statusUrl) {
      try {
        const data = await fetchJson(CONFIG.statusUrl);
        const list = Array.isArray(data) ? data
          : (data.players || data.characters || data.onlinePlayers || data.data || []);
        const ok = data.online !== false;
        setStatus(ok, ok ? 'En línea' : 'Fuera de línea');
        renderOnline(list, ok);
        onlineUpdated.textContent = timeNow();
        return;
      } catch (e) {
        setStatus(false, 'Sin datos');
        renderOnline([], false);
        onlineUpdated.textContent = timeNow();
        document.getElementById('onlineNote').textContent =
          'No se pudo consultar el estado en vivo (' + (e.message || 'error') + '). Verificá el endpoint de estado.';
        return;
      }
    }

    // Sin endpoint: estado genérico (no podemos hacer TCP desde el navegador).
    setStatus(null, 'Ver por launcher');
    onlineCount.textContent = '—';
    onlineBody.innerHTML = '<tr><td colspan="5" class="empty">El listado público de jugadores todavía no está conectado a esta web.<br><span class="muted small">Realmlist: <code>set realmlist ' + esc(CONFIG.realmHost) + '</code> · Puerto: ' + esc(CONFIG.realmPort) + '</span></td></tr>';
    onlineUpdated.textContent = timeNow();
  }

  if (refreshOnline) refreshOnline.addEventListener('click', () => loadOnline(true));

  // ---------------- RANKINGS ----------------
  const rankBody = document.getElementById('rankBody');
  const rankHead = document.getElementById('rankHead');
  const rankNote = document.getElementById('rankNote');
  let currentRank = 'level';
  const rankLoaded = {};

  const RANK_COLS = {
    level: ['#', 'Personaje', 'Nivel', 'Clase', 'Raza'],
    gold:  ['#', 'Personaje', 'Oro', 'Nivel', 'Clase'],
    pvp:   ['#', 'Personaje', 'Honor / Arena', 'Kills', 'Clase'],
    pve:   ['#', 'Personaje', 'Logros / Bosses', 'Nivel', 'Clase']
  };

  function renderRankHead(type) {
    const cols = RANK_COLS[type] || RANK_COLS.level;
    rankHead.innerHTML = '<tr>' + cols.map(c => `<th>${esc(c)}</th>`).join('') + '</tr>';
  }

  function renderRanking(type, rows) {
    renderRankHead(type);
    if (!Array.isArray(rows) || rows.length === 0) {
      rankBody.innerHTML = '<tr><td colspan="5" class="empty">Todavía no hay datos para este ranking.<br><span class="muted small">Se mostrará cuando el reino publique la información.</span></td></tr>';
      return;
    }
    rankBody.innerHTML = rows.map((r, i) => {
      const a = r.name || r.character || '—';
      if (type === 'gold') return `<tr><td class="num">${i+1}</td><td>${esc(a)}</td><td>${esc(r.gold ?? r.money ?? '—')}</td><td>${esc(r.level ?? '—')}</td><td>${esc(r.class || r.className || '—')}</td></tr>`;
      if (type === 'pvp')  return `<tr><td class="num">${i+1}</td><td>${esc(a)}</td><td>${esc(r.rating ?? r.honor ?? r.hk ?? '—')}</td><td>${esc(r.kills ?? r.hk ?? '—')}</td><td>${esc(r.class || r.className || '—')}</td></tr>`;
      if (type === 'pve')  return `<tr><td class="num">${i+1}</td><td>${esc(a)}</td><td>${esc(r.score ?? r.achievements ?? r.bosses ?? '—')}</td><td>${esc(r.level ?? '—')}</td><td>${esc(r.class || r.className || '—')}</td></tr>`;
      return `<tr><td class="num">${i+1}</td><td>${esc(a)}</td><td>${esc(r.level ?? '—')}</td><td>${esc(r.class || r.className || '—')}</td><td>${esc(r.race || r.raceName || '—')}</td></tr>`;
    }).join('');
  }

  async function loadRanking(type, force) {
    currentRank = type;
    renderRankHead(type);
    const url = CONFIG.rankings[type];
    if (!url) {
      renderRanking(type, []);
      rankNote.textContent = 'Ranking en preparación. Cuando el reino publique sus datos, se verán acá automáticamente.';
      return;
    }
    if (rankLoaded[type] && !force) return;
    rankBody.innerHTML = '<tr><td colspan="5" class="empty">Cargando ranking…</td></tr>';
    try {
      const data = await fetchJson(url);
      const rows = Array.isArray(data) ? data : (data.rows || data.data || data.ranking || []);
      renderRanking(type, rows);
      rankLoaded[type] = true;
      rankNote.textContent = 'Actualizado: ' + timeNow() + '.';
    } catch (e) {
      renderRanking(type, []);
      rankNote.textContent = 'No se pudo cargar el ranking (' + (e.message || 'error') + ').';
    }
  }

  document.querySelectorAll('.tab-btn[data-rank]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn[data-rank]').forEach(b => { b.classList.toggle('active', b === btn); b.setAttribute('aria-selected', String(b === btn)); });
      loadRanking(btn.dataset.rank);
    });
  });

  // ---------------- ADDONS ----------------
  const ADDONS = [
    { name: 'ElvUI', desc: 'Reemplaza la interfaz completa con un diseño moderno, limpio y muy configurable.', url: 'https://github.com/ElvUI-WotLK/ElvUI/archive/refs/heads/master.zip', tag: 'Interfaz' },
    { name: 'pfUI', desc: 'Interfaz liviana y completa estilo clásico, ideal si querés algo rápido y simple.', url: 'https://github.com/shagu/pfUI/archive/refs/heads/master.zip', tag: 'Interfaz' },
    { name: 'Details! Damage Meter', desc: 'Medidor de daño, sanación, interrupciones y más. Esencial para PvE.', url: 'https://github.com/Bunny67/Details-WotLK/archive/refs/heads/master.zip', tag: 'Combate' },
    { name: 'Recount', desc: 'Medidor de daño/sanación clásico, fácil de usar.', url: 'https://github.com/bkader/Recount-WoTLK/archive/refs/heads/main.zip', tag: 'Combate' },
    { name: 'Deadly Boss Mods (DBM)', desc: 'Avisos y temporizadores para jefes de raids y dungeons. Imprescindible.', url: 'https://github.com/Zidras/DBM-Warmane/archive/refs/heads/main.zip', tag: 'PvE' },
    { name: 'WeakAuras', desc: 'Alertas visuales y auras personalizables para habilidades, buffs y mecánicas.', url: 'https://github.com/Bunny67/WeakAuras-WotLK/archive/refs/heads/master.zip', tag: 'Combate' },
    { name: 'Omen Threat Meter', desc: 'Medidor de amenaza para saber si el jefe te va a pegar a vos.', url: 'https://github.com/bkader/Omen-WoTLK/archive/refs/heads/main.zip', tag: 'PvE' },
    { name: 'AtlasLoot', desc: 'Consultá el botín de jefes, reputaciones y profesiones dentro del juego.', url: 'https://github.com/NoM0Re/AtlasLootEnhanced/archive/refs/heads/main.zip', tag: 'PvE' },
    { name: 'Questie', desc: 'Misiones en el mapa y guía de leveo. Muy útil para subir nivel.', url: 'https://github.com/widxwer/Questie/archive/refs/heads/335.zip', tag: 'Leveo' },
    { name: 'Carbonite', desc: 'Mapa mejorado, minimapa, misiones y guía en un solo addon.', url: 'https://github.com/heihachi/Carbonite-3.3.5a-Remastered/archive/refs/heads/master.zip', tag: 'Mapa' },
    { name: 'Gatherer', desc: 'Guarda nodos de hierbas, menas y tesoros en el mapa para farmear más fácil.', url: 'https://github.com/bkader/Gatherer-WoTLK/archive/refs/heads/main.zip', tag: 'Farming' },
    { name: 'Bagnon', desc: 'Unifica todas tus bolsas en una sola ventana, con búsqueda.', url: 'https://github.com/RichSteini/Bagnon-3.3.5/archive/refs/heads/main.zip', tag: 'Utilidad' },
    { name: 'Bartender4', desc: 'Personalizá las barras de habilidades: posición, tamaño y teclas.', url: 'https://github.com/NoM0Re/WoW-3.3.5a-Addons/raw/refs/heads/main/src/Addons/Bartender4.zip', tag: 'Interfaz' },
    { name: 'Prat 3.0', desc: 'Mejora el chat: enlaces, colores por clase, historial y formato.', url: 'https://github.com/sylvanaar/prat-3-0/archive/refs/heads/master.zip', tag: 'Chat' },
    { name: 'GearScore Lite', desc: 'Muestra el puntaje de equipo (GS) de los jugadores, clásico de 3.3.5.', url: 'https://github.com/Arcitec/GearScoreLite/archive/refs/heads/master.zip', tag: 'PvE' },
    { name: 'Postal', desc: 'Mejora el buzón: abrir todo, enviar masivo y más comodidad.', url: 'https://github.com/bkader/Postal-WoTLK/archive/refs/heads/main.zip', tag: 'Utilidad' },
    { name: 'OmniCC', desc: 'Agrega texto de enfriamiento (cooldown) sobre tus habilidades.', url: 'https://github.com/NoM0Re/WoW-3.3.5a-Addons/raw/refs/heads/main/src/Addons/OmniCC.zip', tag: 'Interfaz' },
    { name: 'Auctionator', desc: 'Simplifica la casa de subastas: comprar y vender más rápido.', url: 'https://github.com/alchem1ster/WotLK-Auctionator/archive/refs/heads/main.zip', tag: 'Economía' },
    { name: 'HealBot', desc: 'Frames de sanación con clics para curar más cómodo en grupo/raid.', url: 'https://github.com/bkader/HealBot-WoTLK/archive/refs/heads/main.zip', tag: 'Sanación' },
    { name: 'Skada Damage Meter', desc: 'Otro medidor de daño/sanación, liviano y modular.', url: 'https://github.com/bkader/Skada-WoTLK/archive/refs/heads/main.zip', tag: 'Combate' },
    { name: 'ForteXorcist', desc: 'Control de DoTs, cooldowns y timers para clases con tiempos (warlock, etc.).', url: 'https://github.com/iaccus/ForteXorcist/archive/refs/heads/master.zip', tag: 'Clase' },
    { name: 'Cooldowns', desc: 'Muestra el estado y tiempos de reutilización de habilidades importantes.', url: 'https://github.com/bkader/Cooldowns-WotLK/archive/refs/heads/main.zip', tag: 'Combate' }
  ];

  const addonsGrid = document.getElementById('addonsGrid');
  const addonSearch = document.getElementById('addonSearch');
  const addonCount = document.getElementById('addonCount');

  function addonCard(a) {
    return `<article class="card addon-card">
      <div class="addon-meta">${esc(a.tag)}</div>
      <h3>${esc(a.name)}</h3>
      <p>${esc(a.desc)}</p>
      <div class="actions">
        <a class="btn btn-primary" href="${esc(a.url)}" target="_blank" rel="noopener">Descargar</a>
      </div>
    </article>`;
  }

  function renderAddons(filter = '') {
    const q = filter.trim().toLowerCase();
    const list = ADDONS.filter(a => !q || (a.name + ' ' + a.desc + ' ' + a.tag).toLowerCase().includes(q));
    addonsGrid.innerHTML = list.map(addonCard).join('') || '<div class="card"><p class="muted">No se encontró ningún addon con ese nombre.</p></div>';
    addonCount.textContent = list.length + ' addon' + (list.length === 1 ? '' : 's');
  }

  if (addonSearch) addonSearch.addEventListener('input', (e) => renderAddons(e.target.value));

  // ---------------- INIT ----------------
  function init() {
    renderAddons();
    renderRankHead('level');
    const name = (location.hash || '#inicio').replace('#', '');
    showTab(name, false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
