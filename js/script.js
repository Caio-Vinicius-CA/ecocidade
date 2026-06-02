/**
 * EcoCidade — script.js
 * Aplicação principal: catálogo, registro, mapa,
 * monitoramento, alertas, dashboard, ranking, gráficos.
 */

'use strict';

// ── Estado Global ─────────────────────────────
const APP = {
  especies:     [],
  arvores:      [],
  map:          null,
  markers:      [],
  charts:       {},
  updateTarget: null,
  deleteTarget: null,
  weather:      null,
};

// ── LocalStorage ──────────────────────────────
function saveArvores() {
  localStorage.setItem('ecocidade_arvores', JSON.stringify(APP.arvores));
}
function loadArvores() {
  try {
    const raw = localStorage.getItem('ecocidade_arvores');
    APP.arvores = raw ? JSON.parse(raw) : [];
  } catch { APP.arvores = []; }
}
function loadTheme() {
  const saved = localStorage.getItem('ecocidade_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  document.getElementById('darkModeBtn').querySelector('.dm-icon').textContent =
    saved === 'dark' ? '☀️' : '🌙';
}

// ── Utilitários ───────────────────────────────
function genId() { return Date.now().toString(36) + Math.random().toString(36).slice(2); }
function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
function daysSince(iso) {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
}
function statusClass(s) {
  const map = {
    'Saudável':            'status-saudavel',
    'Em Crescimento':      'status-crescendo',
    'Necessita Irrigação': 'status-irrigacao',
    'Requer Atenção':      'status-atencao',
  };
  return map[s] || 'status-saudavel';
}
function growthPercent(arvore) {
  const esp = APP.especies.find(e => e.nome === arvore.especie);
  const ref  = esp ? 1500 : 1000;
  return Math.min(100, Math.round((parseFloat(arvore.altura) || 10) / ref * 100));
}
function toast(msg, type = 'success', duration = 3500) {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icons = { success:'✅', error:'❌', warn:'⚠️', info:'ℹ️' };
  el.innerHTML = `<span>${icons[type] || '💬'}</span><span>${msg}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    el.addEventListener('animationend', () => el.remove());
  }, duration);
}
function openModal(id)  { document.getElementById(id).classList.add('open');    document.body.style.overflow = 'hidden'; }
function closeModal(id) { document.getElementById(id).classList.remove('open'); document.body.style.overflow = '';       }

// ── Welcome Screen ────────────────────────────
function initWelcomeScreen() {
  setTimeout(() => document.getElementById('welcomeScreen').classList.add('hidden'), 2600);
}

// ── Navbar ────────────────────────────────────
function initNavbar() {
  const navbar   = document.getElementById('navbar');
  const burger   = document.getElementById('navBurger');
  const navLinks = document.getElementById('navLinks');

  window.addEventListener('scroll', () => navbar.classList.toggle('scrolled', window.scrollY > 20));
  burger.addEventListener('click',  () => navLinks.classList.toggle('open'));
  navLinks.querySelectorAll('.nav-link').forEach(l => l.addEventListener('click', () => navLinks.classList.remove('open')));

  const sections = document.querySelectorAll('section[id]');
  const obs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        navLinks.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
        const active = navLinks.querySelector(`a[href="#${e.target.id}"]`);
        if (active) active.classList.add('active');
      }
    });
  }, { rootMargin: '-40% 0px -55% 0px' });
  sections.forEach(s => obs.observe(s));
}

// ── Dark Mode ─────────────────────────────────
function initDarkMode() {
  document.getElementById('darkModeBtn').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('ecocidade_theme', next);
    document.getElementById('darkModeBtn').querySelector('.dm-icon').textContent = next === 'dark' ? '☀️' : '🌙';
    setTimeout(renderCharts, 300);
  });
}

// ── Fade In ───────────────────────────────────
function initFadeIn() {
  const obs = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); obs.unobserve(e.target); } });
  }, { threshold: 0.1 });
  document.querySelectorAll('.fade-in').forEach(el => obs.observe(el));
}

// ── Counter Animation ─────────────────────────
function animateCounter(el, target, duration = 1200) {
  let start = null;
  function step(ts) {
    if (!start) start = ts;
    const p = Math.min((ts - start) / duration, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(target * ease);
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
function updateHeroStats() {
  const unique = [...new Set(APP.arvores.map(a => a.responsavel))].length;
  animateCounter(document.getElementById('heroTreeCount'),    APP.arvores.length);
  animateCounter(document.getElementById('heroUserCount'),    unique);
  animateCounter(document.getElementById('heroSpeciesCount'), APP.especies.length);
}

// ── Carregar Espécies ─────────────────────────
async function loadEspecies() {
  try {
    const res = await fetch('data/especie.json');
    if (!res.ok) throw new Error('JSON não encontrado');
    const raw = await res.json();
    APP.especies = await window.EcoAPI.enrichEspeciesWithImages(raw);
  } catch (err) {
    console.error('[EcoCidade] Erro ao carregar espécies:', err);
    APP.especies = [];
    toast('Erro ao carregar catálogo de espécies.', 'error');
  }
}

// ── Catálogo ──────────────────────────────────
function renderCatalogo(filter = '', bioma = '', sort = 'az') {
  const grid = document.getElementById('especiesGrid');
  let list = [...APP.especies];
  if (filter) {
    const q = filter.toLowerCase();
    list = list.filter(e => e.nome.toLowerCase().includes(q) || e.cientifico.toLowerCase().includes(q));
  }
  if (bioma) list = list.filter(e => e.bioma === bioma);
  list.sort((a, b) => sort === 'az' ? a.nome.localeCompare(b.nome) : b.nome.localeCompare(a.nome));

  if (!list.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">🌿</div><p>Nenhuma espécie encontrada.</p></div>`;
    return;
  }
  grid.innerHTML = list.map((e, i) => {
    const imgSrc = e.pexelsImg || e.imagem;
    const imgHtml = imgSrc
      ? `<img class="especie-img" src="${imgSrc}" alt="${e.nome}" loading="lazy" onerror="this.parentNode.innerHTML='<div class=especie-img-placeholder>🌳</div>'">`
      : `<div class="especie-img-placeholder">🌳</div>`;
    return `
    <article class="especie-card" style="animation-delay:${i*.06}s" onclick="openEspecieModal(${e.id})">
      <div class="especie-card-media">
        ${imgHtml}
        <div class="especie-img-banner">${e.nome}</div>
      </div>
      <div class="especie-body">
        <span class="especie-bioma">${e.bioma}</span>
        <h3 class="especie-name">${e.nome}</h3>
        <p class="especie-sci">${e.cientifico}</p>
        <p class="especie-desc">${e.descricao}</p>
        <div class="especie-footer">
          <span class="especie-growth">⏱ ${e.crescimento}</span>
          <button class="btn btn-sm btn-primary" onclick="event.stopPropagation();openEspecieModal(${e.id})">Ver mais</button>
        </div>
      </div>
    </article>`;
  }).join('');
}

function initCatalogo() {
  renderCatalogo();
  const s = document.getElementById('searchEspecies');
  const f = document.getElementById('filterBioma');
  const o = document.getElementById('sortEspecies');
  const apply = () => renderCatalogo(s.value, f.value, o.value);
  s.addEventListener('input', apply);
  f.addEventListener('change', apply);
  o.addEventListener('change', apply);
}

// ── Modal Espécie ─────────────────────────────
function openEspecieModal(id) {
  const e = APP.especies.find(x => x.id === id);
  if (!e) return;
  const imgSrc  = e.pexelsImg || e.imagem;
  const imgHtml = imgSrc ? `<img class="modal-img" src="${imgSrc}" alt="${e.nome}" onerror="this.style.display='none'">` : '';
  document.getElementById('modalContent').innerHTML = `
    ${imgHtml}
    <span class="modal-badge">${e.bioma}</span>
    <h2 class="modal-title" id="modalTitle">${e.nome}</h2>
    <p class="modal-sci">${e.cientifico}</p>
    <p class="modal-desc">${e.descricao}</p>
    <div class="modal-meta">
      <div class="meta-item"><span class="meta-label">⏱ Crescimento</span><span class="meta-val">${e.crescimento}</span></div>
      <div class="meta-item"><span class="meta-label">☁️ CO₂/ano</span><span class="meta-val">~${e.co2} kg</span></div>
    </div>
    <div class="modal-section">
      <h4>✅ Benefícios Ambientais</h4>
      <p>${e.beneficios}</p>
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary" onclick="closeModal('especieModal');document.getElementById('especieReg').value='${e.nome}';document.getElementById('registro').scrollIntoView({behavior:'smooth'})">
        🌱 Registrar Plantio
      </button>
    </div>`;
  openModal('especieModal');
}

function initModals() {
  document.getElementById('modalClose').addEventListener('click',    () => closeModal('especieModal'));
  document.getElementById('modalOverlay').addEventListener('click',  () => closeModal('especieModal'));
  document.getElementById('confirmOverlay').addEventListener('click',() => closeModal('confirmModal'));
  document.getElementById('confirmNo').addEventListener('click',     () => closeModal('confirmModal'));
  document.getElementById('updateOverlay').addEventListener('click', () => closeModal('updateModal'));
  document.getElementById('updateCancel').addEventListener('click',  () => closeModal('updateModal'));

  document.getElementById('confirmYes').addEventListener('click', () => {
    if (APP.deleteTarget) { deleteArvore(APP.deleteTarget); APP.deleteTarget = null; closeModal('confirmModal'); }
  });
  document.getElementById('updateConfirm').addEventListener('click', () => {
    if (APP.updateTarget) {
      const h = parseFloat(document.getElementById('newAltura').value);
      const s = document.getElementById('newStatus').value;
      if (!h || h <= 0) { toast('Informe uma altura válida.', 'warn'); return; }
      updateArvore(APP.updateTarget, h, s);
      APP.updateTarget = null;
      closeModal('updateModal');
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') ['especieModal','confirmModal','updateModal'].forEach(closeModal);
  });
}

// ── Registro de Árvores ───────────────────────
function populateEspecieSelect() {
  const list = document.getElementById('especiesList');
  const cur = document.getElementById('especieReg').value;
  list.innerHTML = APP.especies.map(e => `<option value="${e.nome}">`).join('');
  if (cur) document.getElementById('especieReg').value = cur;
}

function resetRegistroForm() {
  document.getElementById('registroForm').reset();
  document.getElementById('editId').value = '';
  document.getElementById('submitBtn').innerHTML = '<span>🌱</span> Cadastrar Árvore';
  document.getElementById('cancelEdit').style.display = 'none';
}

function initRegistro() {
  populateEspecieSelect();
  document.getElementById('data').value = new Date().toISOString().split('T')[0];

  document.getElementById('registroForm').addEventListener('submit', e => {
    e.preventDefault();
    const id          = document.getElementById('editId').value;
    const responsavel = document.getElementById('responsavel').value.trim();
    const especie     = document.getElementById('especieReg').value;
    const local       = document.getElementById('local').value.trim();
    const data        = document.getElementById('data').value;
    const altura      = document.getElementById('altura').value;
    const status      = document.getElementById('status').value;
    const lat         = document.getElementById('lat').value;
    const lng         = document.getElementById('lng').value;
    const obs         = document.getElementById('obs').value.trim();

    if (!responsavel || !especie || !local || !data || !altura) {
      toast('Preencha todos os campos obrigatórios.', 'warn');
      return;
    }

    const arvore = {
      id: id || genId(), responsavel, especie, local, data,
      altura: parseFloat(altura), status,
      lat: lat ? parseFloat(lat) : null,
      lng: lng ? parseFloat(lng) : null,
      obs,
      criadoEm: id ? (APP.arvores.find(a => a.id === id)?.criadoEm ?? new Date().toISOString()) : new Date().toISOString(),
    };

    if (id) {
      const idx = APP.arvores.findIndex(a => a.id === id);
      if (idx !== -1) APP.arvores[idx] = arvore;
      toast(`✏️ "${especie}" atualizada!`, 'success');
    } else {
      APP.arvores.unshift(arvore);
      toast(`🌱 "${especie}" cadastrada por ${responsavel}!`, 'success');
    }
    saveArvores();
    resetRegistroForm();
    refreshAll();
  });

  document.getElementById('cancelEdit').addEventListener('click', resetRegistroForm);
  document.getElementById('searchArvores').addEventListener('input', e => renderArvoresList(e.target.value));
}

function renderArvoresList(filter = '') {
  const container = document.getElementById('arvoresList');
  let list = [...APP.arvores];
  if (filter) {
    const q = filter.toLowerCase();
    list = list.filter(a =>
      a.responsavel.toLowerCase().includes(q) ||
      a.especie.toLowerCase().includes(q) ||
      a.local.toLowerCase().includes(q)
    );
  }
  if (!list.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">🌱</div><p>${filter ? 'Nenhuma encontrada.' : 'Comece cadastrando sua primeira árvore!'}</p></div>`;
    return;
  }
  container.innerHTML = list.map(a => `
    <div class="arvore-item">
      <div class="arvore-info">
        <h4>🌳 ${a.especie}</h4>
        <p>👤 ${a.responsavel} · 📍 ${a.local}</p>
        <p>📅 ${fmtDate(a.data)} · 📏 ${a.altura} cm</p>
        <span class="status-badge ${statusClass(a.status)}">${a.status}</span>
      </div>
      <div class="arvore-actions">
        <button class="btn-icon" title="Editar"  onclick="editArvore('${a.id}')">✏️</button>
        <button class="btn-icon" title="Excluir" onclick="confirmDeleteArvore('${a.id}')">🗑️</button>
      </div>
    </div>`).join('');
}

function editArvore(id) {
  const a = APP.arvores.find(x => x.id === id);
  if (!a) return;
  document.getElementById('editId').value      = a.id;
  document.getElementById('responsavel').value  = a.responsavel;
  document.getElementById('especieReg').value   = a.especie;
  document.getElementById('local').value        = a.local;
  document.getElementById('data').value         = a.data;
  document.getElementById('altura').value       = a.altura;
  document.getElementById('status').value       = a.status;
  document.getElementById('lat').value          = a.lat ?? '';
  document.getElementById('lng').value          = a.lng ?? '';
  document.getElementById('obs').value          = a.obs ?? '';
  document.getElementById('submitBtn').innerHTML = '<span>💾</span> Salvar Alterações';
  document.getElementById('cancelEdit').style.display = 'inline-flex';
  document.getElementById('registro').scrollIntoView({ behavior: 'smooth' });
}

function confirmDeleteArvore(id) { APP.deleteTarget = id; openModal('confirmModal'); }
function deleteArvore(id) {
  APP.arvores = APP.arvores.filter(a => a.id !== id);
  saveArvores(); refreshAll(); toast('Registro excluído.', 'warn');
}
function updateArvore(id, altura, status) {
  const idx = APP.arvores.findIndex(a => a.id === id);
  if (idx !== -1) { APP.arvores[idx].altura = altura; APP.arvores[idx].status = status; saveArvores(); refreshAll(); toast('📏 Crescimento atualizado!', 'success'); }
}

// ── Mapa ──────────────────────────────────────
function initMap() {
  if (APP.map) return;
  APP.map = L.map('map').setView([-15.77, -47.92], 5);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19,
  }).addTo(APP.map);
  APP.leafletIcon = L.divIcon({ html: '<span style="font-size:1.5rem;line-height:1">🌳</span>', iconSize:[28,28], iconAnchor:[14,28], popupAnchor:[0,-28], className:'' });
}

function renderMapMarkers() {
  if (!APP.map) return;
  APP.markers.forEach(m => APP.map.removeLayer(m));
  APP.markers = [];
  const withCoords = APP.arvores.filter(a => a.lat && a.lng);
  withCoords.forEach(a => {
    const marker = L.marker([a.lat, a.lng], { icon: APP.leafletIcon }).addTo(APP.map)
      .bindPopup(`<div style="font-family:'DM Sans',sans-serif;min-width:180px">
        <strong>🌳 ${a.especie}</strong><br>
        <span style="color:#666;font-size:.85rem">👤 ${a.responsavel}</span><br>
        <span style="color:#666;font-size:.85rem">📅 ${fmtDate(a.data)}</span><br>
        <span style="color:#666;font-size:.85rem">📏 ${a.altura} cm · 📍 ${a.local}</span>
      </div>`);
    APP.markers.push(marker);
  });
  if (withCoords.length) APP.map.fitBounds(L.featureGroup(APP.markers).getBounds().pad(0.3));
}

// ── Monitoramento ─────────────────────────────
function renderMonitoramento() {
  const grid = document.getElementById('monitorGrid');
  if (!APP.arvores.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">📊</div><p>Cadastre sua primeira árvore para monitorar!</p></div>`;
    return;
  }
  grid.innerHTML = APP.arvores.map((a, i) => {
    const pct  = growthPercent(a);
    const days = daysSince(a.data);
    return `
    <div class="monitor-card" style="animation-delay:${i*.05}s">
      <div class="monitor-header">
        <div>
          <div class="monitor-name">${a.responsavel}</div>
          <div class="monitor-especie">${a.especie}</div>
        </div>
        <span class="status-badge ${statusClass(a.status)}">${a.status}</span>
      </div>
      <div class="monitor-stats">
        <div class="mstat"><span class="mstat-label">Altura</span><span class="mstat-val">📏 ${a.altura} cm</span></div>
        <div class="mstat"><span class="mstat-label">Dias</span><span class="mstat-val">📅 ${days}d</span></div>
        <div class="mstat"><span class="mstat-label">Local</span><span class="mstat-val" style="font-size:.78rem">📍 ${a.local}</span></div>
        <div class="mstat"><span class="mstat-label">Plantio</span><span class="mstat-val">${fmtDate(a.data)}</span></div>
      </div>
      <div class="progress-wrap">
        <div class="progress-label"><span>Progresso de Crescimento</span><span>${pct}%</span></div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      </div>
      <div class="monitor-actions">
        <button class="btn btn-sm btn-primary" onclick="openUpdateModal('${a.id}')">📏 Atualizar</button>
        <button class="btn btn-sm btn-ghost"   onclick="editArvore('${a.id}')">✏️ Editar</button>
      </div>
    </div>`;
  }).join('');
}

function openUpdateModal(id) {
  const a = APP.arvores.find(x => x.id === id);
  if (!a) return;
  APP.updateTarget = id;
  document.getElementById('newAltura').value = a.altura;
  document.getElementById('newStatus').value = a.status;
  openModal('updateModal');
}

// ── Alertas ───────────────────────────────────
async function initAlertas() {
  APP.weather = await window.EcoAPI.fetchWeather('Recife');
  renderClimaWidget();
  renderAlertas();
}

function renderClimaWidget() {
  const w = APP.weather;
  document.getElementById('climaLoading').style.display = 'none';
  const dataEl = document.getElementById('climaData');
  dataEl.style.display = 'flex';
  const mock = w.source === 'mock' ? '<small style="opacity:.5"> (simulado)</small>' : '';
  const rain = w.rainExpected
    ? `<div class="clima-alert">💧 Não é necessário irrigar hoje — chuva prevista (${w.rainProb}%)</div>`
    : `<div class="clima-alert">🚿 Suas árvores precisam ser irrigadas hoje!</div>`;
  dataEl.innerHTML = `
    <div class="clima-main">
      <div class="clima-temp">${w.temp}°C</div>
      <div><div style="font-weight:600">${w.city}${mock}</div><div class="clima-desc">${w.description}</div></div>
    </div>
    <div class="clima-details">
      <div class="clima-detail"><span>Sensação</span><span>${w.feels}°C</span></div>
      <div class="clima-detail"><span>Umidade</span><span>${w.humidity}%</span></div>
      <div class="clima-detail"><span>Vento</span><span>${w.windSpeed} km/h</span></div>
    </div>
    ${rain}`;
}

function renderAlertas() {
  const month   = new Date().getMonth();
  const alertas = [];

  alertas.push(!APP.weather?.rainExpected
    ? { type:'sky',     icon:'💧', title:'Irrigação Necessária',  desc:`Sem chuva prevista. Irrigue suas ${APP.arvores.length} árvores hoje.` }
    : { type:'success', icon:'🌧️', title:'Chuva Prevista',        desc:'Não é necessário irrigar. Aproveite a chuva natural!' });

  alertas.push({ type:'warn', icon:'🌿', title:'Adubação Trimestral',
    desc: [0,3,6,9].includes(month) ? '⚠️ Este mês é recomendado adubar as mudas jovens.' : 'Próxima adubação no próximo trimestre.' });

  alertas.push({ type: month >= 5 && month <= 7 ? 'danger' : 'success', icon:'✂️', title:'Período de Poda',
    desc: month >= 5 && month <= 7 ? 'Inverno: período ideal para poda de formação.' : 'Fora do período de poda. Aguarde o inverno.' });

  const atencao = APP.arvores.filter(a => a.status === 'Requer Atenção' || a.status === 'Necessita Irrigação');
  if (atencao.length) alertas.push({ type:'danger', icon:'⚠️', title:`${atencao.length} Árvore(s) Requerem Atenção`, desc: atencao.slice(0,2).map(a => `${a.especie} – ${a.local}`).join('; ') });

  const jovens = APP.arvores.filter(a => daysSince(a.data) < 30);
  if (jovens.length) alertas.push({ type:'info', icon:'🌱', title:`${jovens.length} Mudas Jovens (< 30 dias)`, desc:'Mudas recentes precisam de irrigação diária e proteção solar.' });

  alertas.push({ type:'success', icon:'🪲', title:'Verificação de Pragas',   desc:'Verifique mensalmente sinais de pragas ou doenças nas folhas.' });
  alertas.push({ type:'warn',    icon:'🌞', title:'Protetor Solar Natural',   desc:'Temperaturas acima de 35°C? Aplique cobertura morta ao redor das mudas.' });

  document.getElementById('alertasGrid').innerHTML = alertas.map((a, i) => `
    <div class="alerta-card ${a.type}" style="animation-delay:${i*.07}s">
      <span class="alerta-icon">${a.icon}</span>
      <div><div class="alerta-title">${a.title}</div><div class="alerta-desc">${a.desc}</div></div>
    </div>`).join('');
}

// ── Dashboard ─────────────────────────────────
function updateDashboard() {
  const now      = new Date();
  const trees    = APP.arvores.length;
  const users    = [...new Set(APP.arvores.map(a => a.responsavel))].length;
  const species  = [...new Set(APP.arvores.map(a => a.especie))].length;
  const co2      = APP.arvores.reduce((acc, a) => {
    const esp = APP.especies.find(e => e.nome === a.especie);
    return acc + ((esp?.co2 ?? 22) * Math.min(daysSince(a.data) / 365, 1));
  }, 0);
  const thisMonth = APP.arvores.filter(a => {
    const d = new Date(a.data);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;

  document.getElementById('kpiTrees').textContent   = trees;
  document.getElementById('kpiUsers').textContent   = users;
  document.getElementById('kpiSpecies').textContent = species;
  document.getElementById('kpiCO2').textContent     = `${Math.round(co2)} kg`;
  document.getElementById('kpiMonth').textContent   = thisMonth;
}

// ── Gráficos ──────────────────────────────────
function getChartColors() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    text:   dark ? '#9fc4ad' : '#3d5a47',
    grid:   dark ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.06)',
    greens: ['#2d6a4f','#40916c','#74c69d','#b7e4c7','#d8f3dc','#1b4332','#52b788','#95d5b2','#e9a825','#f4c842'],
  };
}

function renderCharts() {
  Object.values(APP.charts).forEach(ch => ch?.destroy());
  APP.charts = {};
  const c = getChartColors();

  // Espécies mais plantadas
  const especiesCount = {};
  APP.arvores.forEach(a => { especiesCount[a.especie] = (especiesCount[a.especie] || 0) + 1; });
  APP.charts.especies = new Chart(document.getElementById('chartEspecies'), {
    type: 'doughnut',
    data: { labels: Object.keys(especiesCount).length ? Object.keys(especiesCount) : ['Nenhuma'],
            datasets: [{ data: Object.values(especiesCount).length ? Object.values(especiesCount) : [1], backgroundColor: c.greens, borderWidth: 0 }] },
    options: { responsive: true, plugins: { legend: { position:'bottom', labels:{ color:c.text, font:{size:11}, boxWidth:12, padding:10 } } } },
  });

  // Árvores por mês
  const months = [], monthData = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() - i, 1);
    months.push(d.toLocaleDateString('pt-BR', { month:'short', year:'2-digit' }));
    monthData.push(APP.arvores.filter(a => { const ad = new Date(a.data); return ad.getMonth() === d.getMonth() && ad.getFullYear() === d.getFullYear(); }).length);
  }
  APP.charts.meses = new Chart(document.getElementById('chartMeses'), {
    type: 'bar',
    data: { labels: months, datasets: [{ label:'Árvores', data:monthData, backgroundColor:'rgba(45,106,79,.75)', borderColor:'#2d6a4f', borderWidth:2, borderRadius:6 }] },
    options: { responsive:true, plugins:{legend:{display:false}}, scales:{ x:{ticks:{color:c.text},grid:{color:c.grid}}, y:{ticks:{color:c.text,stepSize:1},grid:{color:c.grid},beginAtZero:true} } },
  });

  // Participação
  const userCount = {};
  APP.arvores.forEach(a => { userCount[a.responsavel] = (userCount[a.responsavel] || 0) + 1; });
  APP.charts.usuarios = new Chart(document.getElementById('chartUsuarios'), {
    type: 'polarArea',
    data: { labels: Object.keys(userCount).length ? Object.keys(userCount) : ['Nenhum'],
            datasets: [{ data: Object.values(userCount).length ? Object.values(userCount) : [1], backgroundColor: c.greens.map(x => x+'bb'), borderWidth:0 }] },
    options: { responsive:true, plugins:{legend:{position:'bottom',labels:{color:c.text,font:{size:11},boxWidth:12}}}, scales:{r:{ticks:{display:false},grid:{color:c.grid}}} },
  });
}

// ── Ranking ───────────────────────────────────
function renderRanking() {
  const container = document.getElementById('rankingList');
  if (!APP.arvores.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">🏆</div><p>O ranking aparece após o primeiro cadastro!</p></div>`;
    return;
  }
  const userMap = {};
  APP.arvores.forEach(a => {
    if (!userMap[a.responsavel]) userMap[a.responsavel] = { name:a.responsavel, count:0, score:0 };
    userMap[a.responsavel].count++;
    const esp = APP.especies.find(e => e.nome === a.especie);
    userMap[a.responsavel].score += 10 + (esp?.co2 ?? 10);
  });
  const ranking = Object.values(userMap).sort((a, b) => b.score - a.score);
  const medals  = ['🥇','🥈','🥉'];
  container.innerHTML = ranking.map((u, i) => `
    <div class="ranking-item" style="animation-delay:${i*.06}s">
      <span class="rank-pos">${i+1}</span>
      <span class="rank-medal">${medals[i] || '🌱'}</span>
      <div class="rank-info">
        <div class="rank-name">${u.name}</div>
        <div class="rank-trees">${u.count} árvore${u.count!==1?'s':''} plantada${u.count!==1?'s':''}</div>
      </div>
      <div class="rank-score">${u.score} <span>pts</span></div>
    </div>`).join('');
}

// ── Refresh Geral ─────────────────────────────
function refreshAll() {
  renderArvoresList(document.getElementById('searchArvores').value);
  renderMapMarkers();
  renderMonitoramento();
  renderAlertas();
  updateDashboard();
  renderCharts();
  renderRanking();
  updateHeroStats();
}

// ── Demo Data ─────────────────────────────────
function loadDemoData() {
  if (APP.arvores.length > 0) return;
  APP.arvores = [
    { id:genId(), responsavel:'Ana Souza',    especie:'Ipê Amarelo',     local:'Parque Ibirapuera, SP',      data:'2024-03-15', altura:120, status:'Saudável',            lat:-23.5873, lng:-46.6572, obs:'Plantada durante semana ambiental' },
    { id:genId(), responsavel:'Carlos Lima',  especie:'Pau-Brasil',      local:'Praça da República, RJ',     data:'2024-06-01', altura:85,  status:'Em Crescimento',      lat:-22.9068, lng:-43.1729, obs:'Projeto de conservação' },
    { id:genId(), responsavel:'Beatriz Rios', especie:'Angico-Vermelho', local:'Escola Estadual, CE',        data:'2024-08-20', altura:60,  status:'Necessita Irrigação', lat:-3.7172,  lng:-38.5433, obs:'Plantada com alunos' },
    { id:genId(), responsavel:'Ana Souza',    especie:'Embaúba',         local:'Margem Rio Pinheiros, SP',   data:'2025-01-10', altura:200, status:'Saudável',            lat:-23.5964, lng:-46.6897, obs:'Pioneira para atrair fauna' },
    { id:genId(), responsavel:'Diego Matos',  especie:'Buriti',           local:'Chapada dos Veadeiros, GO', data:'2025-02-28', altura:150, status:'Em Crescimento',      lat:-14.1421, lng:-47.5319, obs:'Recuperação de vereda' },
    { id:genId(), responsavel:'Carlos Lima',  especie:'Pequi',           local:'Jardim Botânico, DF',        data:'2025-03-05', altura:45,  status:'Requer Atenção',      lat:-15.8777, lng:-47.9292, obs:'Solo muito seco' },
    { id:genId(), responsavel:'Fernanda Paz', especie:'Andiroba',        local:'RPPN Manaus, AM',            data:'2025-04-12', altura:90,  status:'Saudável',            lat:-3.1190,  lng:-60.0217, obs:'Área de reserva' },
  ].map(a => ({ ...a, criadoEm: new Date().toISOString() }));
  saveArvores();
}

// ── Inicialização ─────────────────────────────
async function init() {
  initWelcomeScreen();
  loadTheme();
  loadArvores();
  await loadEspecies();
  loadDemoData();
  initNavbar();
  initDarkMode();
  initFadeIn();
  initModals();
  initCatalogo();
  initRegistro();
  initMap();
  initAlertas();
  refreshAll();
  setInterval(refreshAll, 5 * 60 * 1000);

  // Expõe funções para handlers inline no HTML
  window.openEspecieModal    = openEspecieModal;
  window.editArvore          = editArvore;
  window.confirmDeleteArvore = confirmDeleteArvore;
  window.openUpdateModal     = openUpdateModal;
}

document.addEventListener('DOMContentLoaded', init);