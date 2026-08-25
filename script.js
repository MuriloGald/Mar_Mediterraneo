/* ==========================================================================
   PORTAL HARMONIA MAR MEDITERRÂNEO — SUPABASE v4 (Produção)
   ========================================================================== */

// ============================================================
// SUPABASE CLIENT
// ============================================================
const SUPABASE_URL  = 'https://lwateilrejybbgwrlvxd.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx3YXRlaWxyZWp5YmJnd3JsdnhkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA0MzE3OTQsImV4cCI6MjA5NjAwNzc5NH0.DAUktRelXm23RAGUTRTbJKOF3BJhml0XtDpNWDbnejo';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON);

// ============================================================
// CONSTANTES FIXAS DO CONDOMÍNIO
// ============================================================
const CONSUMPTION_RATES = { water: 7.50, gas: 23.17 };

const ALL_YEAR_MONTHS = [
  'Janeiro/2026','Fevereiro/2026','Março/2026','Abril/2026',
  'Maio/2026','Junho/2026','Julho/2026','Agosto/2026',
  'Setembro/2026','Outubro/2026','Novembro/2026','Dezembro/2026'
];

const SEED_PREVIOUS_READINGS = {
  'Apto 101': { water: 112.50, gas: 42.10 },
  'Apto 102': { water: 130.20, gas: 50.40 },
  'Apto 201': { water: 95.80,  gas: 38.60 },
  'Apto 202': { water: 121.40, gas: 48.20 },
  'Apto 301': { water: 104.30, gas: 40.50 },
  'Apto 302': { water: 118.90, gas: 45.30 },
  'Apto 401': { water: 125.60, gas: 49.80 },
  'Apto 402': { water: 140.10, gas: 55.70 }
};

// ============================================================
// ESTADO EM MEMÓRIA
// ============================================================
let appState = {
  currentUser:    null,
  activeProfile:  'morador',
  userUnit:       '',
  userName:       '',
  users:          {},
  missions:       [],
  readingsHistory:[],
  allOccurrences: [],
  polls:          [],
  forumPosts:     [],
  payments:       {},
  consumptionRates: CONSUMPTION_RATES
};

// ============================================================
// SUPABASE: CARREGAMENTO PARALELO DE TODAS AS TABELAS
// ============================================================
async function loadFromSupabase() {
  const setBar = (pct) => {
    const el = document.getElementById('loading-bar');
    if (el) el.style.width = pct + '%';
  };

  setBar(10);

  const [
    { data: residents  },
    { data: missions   },
    { data: readings   },
    { data: occs       },
    { data: polls      },
    { data: posts      },
    { data: pays       }
  ] = await Promise.all([
    sb.from('residents').select('*'),
    sb.from('missions').select('*').order('created_at', { ascending: true }),
    sb.from('readings_history').select('*').order('created_at', { ascending: true }),
    sb.from('occurrences').select('*').order('created_at', { ascending: false }),
    sb.from('polls').select('*'),
    sb.from('forum_posts').select('*').order('created_at', { ascending: false }),
    sb.from('payments').select('*')
  ]);

  setBar(75);

  // Moradores
  appState.users = {};
  (residents || []).forEach(r => {
    appState.users[r.id] = { name: r.name, role: r.role, password: r.password };
  });

  // Fallback local para o Síndico — garante acesso mesmo se o banco não tiver o registro
  if (!appState.users['Síndico'] || appState.users['Síndico'].role !== 'sindico') {
    appState.users['Síndico'] = { name: 'Dione Borges (Síndico)', role: 'sindico', password: 'Cudebod3' };
  }

  // Missões
  appState.missions = (missions || []).map(m => ({
    id: m.id, title: m.title, description: m.description,
    recurrence: m.recurrence, isRecurring: m.is_recurring,
    status: m.status, dueDate: m.due_date,
    customRecurrence: m.custom_recurrence || ''
  }));

  // Histórico de leituras
  appState.readingsHistory = (readings || []).map(r => ({
    _dbId: r.id, unit: r.unit, month: r.month,
    waterReading:     parseFloat(r.water_reading),
    waterPrevious:    parseFloat(r.water_previous),
    waterConsumption: parseFloat(r.water_consumption),
    waterCost:        parseFloat(r.water_cost),
    gasReading:       parseFloat(r.gas_reading),
    gasPrevious:      parseFloat(r.gas_previous),
    gasConsumption:   parseFloat(r.gas_consumption),
    gasCost:          parseFloat(r.gas_cost),
    totalCost:        parseFloat(r.total_cost),
    isInitial:        r.is_initial
  }));

  // Ocorrências
  appState.allOccurrences = (occs || []).map(o => ({
    id: o.id, category: o.category, location: o.location,
    description: o.description, date: o.date,
    status: o.status, unit: o.unit, hasPhoto: o.has_photo
  }));

  // Enquetes (votos guardados por browser no localStorage)
  const savedVotes = JSON.parse(localStorage.getItem('med_votes') || '{}');
  appState.polls = (polls || []).map(p => ({
    id: p.id, question: p.question,
    options: p.options, votes: p.votes,
    totalVotes: p.total_votes,
    votedOption: savedVotes[p.id] ?? null
  }));

  // Fórum (curtidas guardadas por browser)
  const savedLikes = JSON.parse(localStorage.getItem('med_likes') || '{}');
  appState.forumPosts = (posts || []).map(p => ({
    id: p.id, category: p.category, title: p.title,
    content: p.content, author: p.author, date: p.date,
    likes: p.likes, liked: savedLikes[p.id] ?? false,
    comments: p.comments || []
  }));

  // Pagamentos — carrega do banco e garante fallback local para todos os IDs conhecidos
  const savedPaymentsLocal = JSON.parse(localStorage.getItem('med_payments') || '{}');
  appState.payments = {};
  (pays || []).forEach(p => { appState.payments[p.id] = p.is_paid; });
  // Inicializa IDs que não vieram do banco (novos itens) usando localStorage como backup
  const KNOWN_PAYMENT_IDS = ['faxineira','prolabore','celesc','aguas','otis','gas','seguro','iss','contabilidade'];
  KNOWN_PAYMENT_IDS.forEach(id => {
    if (appState.payments[id] === undefined) {
      appState.payments[id] = savedPaymentsLocal[id] ?? false;
    }
  });

  // Sessão (apenas o ID da unidade em localStorage)
  const session = localStorage.getItem('med_session');
  if (session && appState.users[session]) {
    appState.currentUser   = session;
    appState.userUnit      = session;
    appState.userName      = appState.users[session].name;
    appState.activeProfile = appState.users[session].role;
  }

  setBar(100);
}

// ============================================================
// SUPABASE: OPERAÇÕES DE ESCRITA (otimistas: UI primeiro, DB depois)
// ============================================================
async function dbInsertOccurrence(o) {
  const { error } = await sb.from('occurrences').insert({
    id: o.id, category: o.category, location: o.location,
    description: o.description, date: o.date,
    status: o.status, unit: o.unit, has_photo: o.hasPhoto
  });
  if (error) console.error('[DB] insertOccurrence:', error.message);
}

async function dbUpdateOccurrenceStatus(id, status) {
  const { error } = await sb.from('occurrences').update({ status }).eq('id', id);
  if (error) console.error('[DB] updateOccurrenceStatus:', error.message);
}

async function dbInsertMission(m) {
  const { error } = await sb.from('missions').insert({
    id: m.id, title: m.title, description: m.description,
    recurrence: m.recurrence, is_recurring: m.isRecurring,
    status: m.status, due_date: m.dueDate,
    custom_recurrence: m.customRecurrence || ''
  });
  if (error) console.error('[DB] insertMission:', error.message);
}

async function dbUpdateMission(m) {
  const { error } = await sb.from('missions').update({
    status: m.status, is_recurring: m.isRecurring
  }).eq('id', m.id);
  if (error) console.error('[DB] updateMission:', error.message);
}

async function dbDeleteMission(id) {
  const { error } = await sb.from('missions').delete().eq('id', id);
  if (error) console.error('[DB] deleteMission:', error.message);
}

async function dbUpsertReading(r) {
  if (r._dbId) {
    const { error } = await sb.from('readings_history').update({
      water_reading: r.waterReading, water_previous: r.waterPrevious,
      water_consumption: r.waterConsumption, water_cost: r.waterCost,
      gas_reading: r.gasReading, gas_previous: r.gasPrevious,
      gas_consumption: r.gasConsumption, gas_cost: r.gasCost,
      total_cost: r.totalCost, is_initial: r.isInitial
    }).eq('id', r._dbId);
    if (error) console.error('[DB] updateReading:', error.message);
  } else {
    const { data, error } = await sb.from('readings_history').insert({
      unit: r.unit, month: r.month,
      water_reading: r.waterReading, water_previous: r.waterPrevious,
      water_consumption: r.waterConsumption, water_cost: r.waterCost,
      gas_reading: r.gasReading, gas_previous: r.gasPrevious,
      gas_consumption: r.gasConsumption, gas_cost: r.gasCost,
      total_cost: r.totalCost, is_initial: r.isInitial
    }).select().single();
    if (error) console.error('[DB] insertReading:', error.message);
    if (data) r._dbId = data.id;
  }
}

async function dbUpdatePayment(id, isPaid) {
  // upsert: cria a linha se não existir no banco, atualiza se já existir
  const { error } = await sb.from('payments').upsert({
    id, is_paid: isPaid, updated_at: new Date().toISOString()
  }, { onConflict: 'id' });
  if (error) console.error('[DB] upsertPayment:', error.message);
}

async function dbVotePoll(pollId, optIdx) {
  const poll = appState.polls.find(p => p.id === pollId);
  if (!poll) return;
  const { error } = await sb.from('polls').update({
    votes: poll.votes, total_votes: poll.totalVotes
  }).eq('id', pollId);
  if (error) console.error('[DB] votePoll:', error.message);
  const saved = JSON.parse(localStorage.getItem('med_votes') || '{}');
  saved[pollId] = optIdx;
  localStorage.setItem('med_votes', JSON.stringify(saved));
}

async function dbInsertForumPost(post) {
  const { error } = await sb.from('forum_posts').insert({
    id: post.id, category: post.category, title: post.title,
    content: post.content, author: post.author, date: post.date,
    likes: post.likes, comments: post.comments
  });
  if (error) console.error('[DB] insertForumPost:', error.message);
}

async function dbUpdateForumPost(post) {
  const { error } = await sb.from('forum_posts').update({
    likes: post.likes, comments: post.comments
  }).eq('id', post.id);
  if (error) console.error('[DB] updateForumPost:', error.message);
  const saved = JSON.parse(localStorage.getItem('med_likes') || '{}');
  saved[post.id] = post.liked;
  localStorage.setItem('med_likes', JSON.stringify(saved));
}

// ============================================================
// SUPABASE REALTIME — atualizações ao vivo entre usuários
// ============================================================
function setupRealtimeSubscriptions() {
  // Ocorrências ao vivo
  sb.channel('occs-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'occurrences' }, payload => {
      if (payload.eventType === 'INSERT') {
        const o = payload.new;
        if (!appState.allOccurrences.find(x => x.id === o.id)) {
          appState.allOccurrences.unshift({
            id: o.id, category: o.category, location: o.location,
            description: o.description, date: o.date,
            status: o.status, unit: o.unit, hasPhoto: o.has_photo
          });
          renderMyOccurrences();
          renderAllOccurrences();
        }
      } else if (payload.eventType === 'UPDATE') {
        const idx = appState.allOccurrences.findIndex(x => x.id === payload.new.id);
        if (idx >= 0) {
          appState.allOccurrences[idx].status = payload.new.status;
          renderMyOccurrences();
          renderAllOccurrences();
        }
      }
    })
    .subscribe();

  // Fórum ao vivo
  sb.channel('forum-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'forum_posts' }, payload => {
      const savedLikes = JSON.parse(localStorage.getItem('med_likes') || '{}');
      if (payload.eventType === 'INSERT') {
        const p = payload.new;
        if (!appState.forumPosts.find(x => x.id === p.id)) {
          appState.forumPosts.unshift({
            id: p.id, category: p.category, title: p.title,
            content: p.content, author: p.author, date: p.date,
            likes: p.likes, liked: savedLikes[p.id] ?? false,
            comments: p.comments || []
          });
          const f = document.querySelector('.filter-btn.active')?.getAttribute('data-filter') || 'all';
          renderForumPosts(f);
        }
      } else if (payload.eventType === 'UPDATE') {
        const idx = appState.forumPosts.findIndex(x => x.id === payload.new.id);
        if (idx >= 0) {
          appState.forumPosts[idx].likes    = payload.new.likes;
          appState.forumPosts[idx].comments = payload.new.comments || [];
        }
      }
    })
    .subscribe();
}

// ============================================================
// SINTETIZADOR DE ÁUDIO WEB
// ============================================================
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playSound(type) {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  const now = audioCtx.currentTime;
  if (type === 'click') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(600, now);
    osc.frequency.exponentialRampToValueAtTime(150, now + 0.08);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.start(now); osc.stop(now + 0.08);
  } else if (type === 'success') {
    [261.63, 329.63, 392.00, 523.25].forEach((freq, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.connect(g); g.connect(audioCtx.destination); o.type = 'triangle';
      o.frequency.setValueAtTime(freq, now + i * 0.06);
      g.gain.setValueAtTime(0.08, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.35);
      o.start(now + i * 0.06); o.stop(now + i * 0.06 + 0.4);
    });
  } else if (type === 'warning') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.linearRampToValueAtTime(220, now + 0.15);
    osc.frequency.linearRampToValueAtTime(140, now + 0.3);
    const osc2 = audioCtx.createOscillator();
    osc2.connect(gain); osc2.type = 'sine';
    osc2.frequency.setValueAtTime(143, now);
    osc2.frequency.linearRampToValueAtTime(223, now + 0.15);
    osc2.frequency.linearRampToValueAtTime(143, now + 0.3);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.start(now); osc2.start(now); osc.stop(now + 0.5); osc2.stop(now + 0.5);
  }
}

// ============================================================
// TOASTS (NOTIFICAÇÕES FLUTUANTES)
// ============================================================
function showToast(message, type = 'indigo') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const iconMap = { success: 'check-circle', warning: 'alert-triangle' };
  toast.innerHTML = `
    <div class="toast-icon"><i data-lucide="${iconMap[type] || 'info'}"></i></div>
    <div class="toast-message">${message}</div>`;
  container.appendChild(toast);
  lucide.createIcons();
  if (type === 'success') playSound('success');
  else if (type === 'warning') playSound('warning');
  else playSound('click');
  setTimeout(() => toast.remove(), 4000);
}

// ============================================================
// ENGINE SPA (ROUTER E NAVEGAÇÃO)
// ============================================================
const sectionHeaders = {
  dashboard:    { title: 'Painel Geral',                    subtitle: 'Visão geral do condomínio, consumos e chamados ativos.' },
  ocorrencias:  { title: 'Ocorrências e Manutenção',        subtitle: 'Registre problemas prediais e acompanhe o status de resolução.' },
  transparencia:{ title: 'Portal de Transparência',         subtitle: 'Documentos oficiais, fluxo financeiro e assembleias ativas.' },
  forum:        { title: 'Fórum de Moradores',              subtitle: 'Canal aberto de conversação, sugestões e integração entre vizinhos.' },
  gestao:       { title: 'Painel de Operações (Síndico)',   subtitle: 'Gestão de contas, concessionárias, leituras e manutenções.' }
};

function initRouter() {
  const navItems     = document.querySelectorAll('.nav-item');
  const sections     = document.querySelectorAll('.spa-section');
  const sectionTitle    = document.getElementById('section-title');
  const sectionSubtitle = document.getElementById('section-subtitle');

  navItems.forEach(item => {
    item.addEventListener('click', () => {
      playSound('click');
      const target = item.getAttribute('data-target');
      navItems.forEach(n => n.classList.remove('active'));
      item.classList.add('active');
      sections.forEach(s => { s.classList.remove('active-section'); if (s.id === target) s.classList.add('active-section'); });
      if (sectionHeaders[target]) {
        sectionTitle.textContent    = sectionHeaders[target].title;
        sectionSubtitle.textContent = sectionHeaders[target].subtitle;
      }
      if (target === 'transparencia') renderFinancialChart();
    });
  });

  document.querySelectorAll('.btn-goto-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelector(`.nav-item[data-target="${btn.getAttribute('data-target')}"]`)?.click();
    });
  });
}

// ============================================================
// RELÓGIO DIGITAL
// ============================================================
function startClock() {
  const clockEl = document.getElementById('digital-clock');
  setInterval(() => { if(clockEl) clockEl.textContent = new Date().toTimeString().split(' ')[0]; }, 1000);
}

// ============================================================
// CONTROLE DE SESSÃO E AUTENTICAÇÃO
// ============================================================
function checkAuth() {
  const loginContainer = document.getElementById('login-container');
  const appContainer   = document.getElementById('app-container');

  if (appState.currentUser) {
    loginContainer.classList.add('inactive');
    appContainer.style.display = 'grid';

    const user         = appState.users[appState.currentUser];
    const profileBadge = document.getElementById('active-profile-badge');

    if (user.role === 'sindico') {
      profileBadge.className = 'badge badge-indigo';
      profileBadge.innerHTML = `<i data-lucide="shield-check" style="width:14px;height:14px;"></i> Acesso: Síndico`;
      document.getElementById('btn-nav-gestao').style.display    = 'flex';
      document.getElementById('restricted-overlay').style.display = 'none';
    } else {
      profileBadge.className = 'badge badge-success';
      profileBadge.innerHTML = `<i data-lucide="user" style="width:14px;height:14px;"></i> Acesso: ${appState.userUnit}`;
      document.getElementById('btn-nav-gestao').style.display    = 'none';
      document.getElementById('restricted-overlay').style.display = 'flex';
    }

    const nameEl = document.getElementById('user-display-name');
    if (nameEl) nameEl.textContent = user.role === 'sindico'
      ? 'Síndico (Mar Mediterrâneo)'
      : `${appState.userName} (${appState.userUnit})`;

    renderMyOccurrences();
    renderAllOccurrences();
    renderResidentConsumption();
    renderPolls();
    renderForumPosts();
    renderMissions(currentMissionsTab);
    renderPayments();
    renderReadingsReport();
  } else {
    loginContainer.classList.remove('inactive');
    appContainer.style.display = 'none';
  }
  lucide.createIcons();
}

function initAuthSystem() {
  const formLogin        = document.getElementById('form-login');
  const loginUnit        = document.getElementById('login-unit');
  const loginPassword    = document.getElementById('login-password');
  const btnToggle        = document.getElementById('btn-toggle-login-pass');
  const loginPassEye     = document.getElementById('login-pass-eye');
  const btnLogout        = document.getElementById('btn-logout');
  let showPassword = false;

  btnToggle.addEventListener('click', () => {
    playSound('click');
    showPassword = !showPassword;
    loginPassword.type = showPassword ? 'text' : 'password';
    loginPassEye.setAttribute('data-lucide', showPassword ? 'eye-off' : 'eye');
    lucide.createIcons();
  });

  formLogin.addEventListener('submit', (e) => {
    e.preventDefault();
    const unit     = loginUnit.value;
    const password = loginPassword.value;
    const user     = appState.users[unit];

    if (user && user.password === password) {
      playSound('success');
      appState.currentUser   = unit;
      appState.userUnit      = unit;
      appState.userName      = user.name;
      appState.activeProfile = user.role;
      localStorage.setItem('med_session', unit);
      showToast(`Bem-vindo de volta, ${user.name}!`, 'success');
      checkAuth();
      loginPassword.value = '';
    } else {
      playSound('warning');
      loginPassword.classList.add('shake-input');
      showToast('Senha incorreta! Tente novamente.', 'warning');
      setTimeout(() => loginPassword.classList.remove('shake-input'), 500);
    }
  });

  btnLogout.addEventListener('click', () => {
    playSound('click');
    appState.currentUser   = null;
    appState.userUnit      = '';
    appState.userName      = '';
    appState.activeProfile = 'morador';
    localStorage.removeItem('med_session');
    showToast('Sessão encerrada com sucesso.', 'indigo');
    checkAuth();
  });
}

// ============================================================
// GRÁFICO FINANCEIRO SVG
// ============================================================
function renderFinancialChart() {
  const svg = document.getElementById('financial-svg-chart');
  if (!svg) return;
  svg.innerHTML = '';
  const H = 200, W = 400;
  for (let i = 1; i <= 4; i++) {
    const y = H - (i * 40) - 20;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', '40'); line.setAttribute('y1', y);
    line.setAttribute('x2', W - 20); line.setAttribute('y2', y);
    line.setAttribute('stroke', 'rgba(255,255,255,0.05)');
    line.setAttribute('stroke-dasharray', '4');
    svg.appendChild(line);
  }
  const maxVal = 20000;
  const bars = [
    { label: 'Receitas', val: 18420, color: 'var(--color-emerald)' },
    { label: 'Despesas', val: 13910, color: 'var(--color-orange)'  },
    { label: 'Caixa',    val:  5473, color: 'var(--color-cyan)'    }
  ];
  bars.forEach((bar, i) => {
    const bW = 55, sp = 110, x = 50 + i * sp;
    const bH = (bar.val / maxVal) * (H - 60);
    const y  = H - bH - 30;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', x); rect.setAttribute('y', H - 30);
    rect.setAttribute('width', bW); rect.setAttribute('height', 0);
    rect.setAttribute('rx', '6'); rect.setAttribute('fill', bar.color);
    rect.setAttribute('style', `filter:drop-shadow(0 0 6px ${bar.color}88)`);
    const aH = document.createElementNS('http://www.w3.org/2000/svg', 'animate');
    aH.setAttribute('attributeName','height'); aH.setAttribute('from','0'); aH.setAttribute('to', bH);
    aH.setAttribute('dur','1.2s'); aH.setAttribute('fill','freeze');
    aH.setAttribute('calcMode','spline'); aH.setAttribute('keySplines','0.4 0 0.2 1');
    const aY = document.createElementNS('http://www.w3.org/2000/svg', 'animate');
    aY.setAttribute('attributeName','y'); aY.setAttribute('from', H - 30); aY.setAttribute('to', y);
    aY.setAttribute('dur','1.2s'); aY.setAttribute('fill','freeze');
    aY.setAttribute('calcMode','spline'); aY.setAttribute('keySplines','0.4 0 0.2 1');
    rect.appendChild(aH); rect.appendChild(aY); g.appendChild(rect);
    const vt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    vt.setAttribute('x', x + bW / 2); vt.setAttribute('y', y - 8);
    vt.setAttribute('text-anchor','middle'); vt.setAttribute('fill','#fff');
    vt.setAttribute('font-size','9px'); vt.setAttribute('font-weight','700'); vt.setAttribute('opacity','0');
    vt.textContent = `R$ ${bar.val.toLocaleString('pt-BR')}`;
    const aO = document.createElementNS('http://www.w3.org/2000/svg', 'animate');
    aO.setAttribute('attributeName','opacity'); aO.setAttribute('from','0'); aO.setAttribute('to','1');
    aO.setAttribute('begin','0.9s'); aO.setAttribute('dur','0.4s'); aO.setAttribute('fill','freeze');
    vt.appendChild(aO); g.appendChild(vt);
    const lt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    lt.setAttribute('x', x + bW / 2); lt.setAttribute('y', H - 12);
    lt.setAttribute('text-anchor','middle'); lt.setAttribute('fill','var(--text-secondary)');
    lt.setAttribute('font-size','9px'); lt.setAttribute('font-weight','600');
    lt.textContent = bar.label; g.appendChild(lt);
    svg.appendChild(g);
  });
}

// ============================================================
// OCORRÊNCIAS & CHAMADOS
// ============================================================
function renderMyOccurrences() {
  const mini     = document.getElementById('my-ocorrencias-mini');
  const detailed = document.getElementById('ocorrencias-list-my');
  if (!mini || !detailed) return;
  mini.innerHTML = ''; detailed.innerHTML = '';

  const mine = appState.allOccurrences.filter(o => o.unit === appState.userUnit);
  if (mine.length === 0) {
    const empty = `<div class="no-data"><i data-lucide="clipboard"></i><p>Nenhuma ocorrência registrada por você.</p></div>`;
    mini.innerHTML = empty; detailed.innerHTML = empty;
    lucide.createIcons(); return;
  }

  mine.forEach(occ => {
    const bc = occ.status === 'Em Manutenção' ? 'badge-orange' : occ.status === 'Resolvido' ? 'badge-success' : 'badge-indigo';
    const m = document.createElement('div'); m.className = 'mini-res-item';
    m.innerHTML = `<div class="mini-res-info"><h5>${occ.category}</h5><span>${occ.date} • ${occ.location}</span></div><span class="badge ${bc}">${occ.status}</span>`;
    mini.appendChild(m);

    let sb2 = `<span class="badge badge-indigo">${occ.status}</span>`;
    if (occ.status === 'Em Manutenção') sb2 = `<span class="badge badge-orange blink-fast"><i data-lucide="wrench"></i> ${occ.status}</span>`;
    if (occ.status === 'Resolvido')     sb2 = `<span class="badge badge-success"><i data-lucide="check"></i> ${occ.status}</span>`;

    const d = document.createElement('div'); d.className = 'occ-card-item';
    d.innerHTML = `
      <div class="occ-card-header"><div class="occ-title-box"><h5>${occ.category}</h5><span><i data-lucide="map-pin"></i> ${occ.location}</span></div>${sb2}</div>
      <div class="occ-body"><p>${occ.description}</p></div>
      <div class="occ-footer-actions"><span class="occ-meta-unit"><i data-lucide="calendar"></i> Aberto em: ${occ.date}</span>${occ.hasPhoto ? '<span class="badge badge-cyan btn-sm"><i data-lucide="image"></i> Evidência Anexada</span>' : ''}</div>`;
    detailed.appendChild(d);
  });
  lucide.createIcons();
}

function renderAllOccurrences() {
  const container = document.getElementById('ocorrencias-list-all');
  if (!container) return;
  container.innerHTML = '';
  const order = { 'Aguardando': 0, 'Em Manutenção': 1, 'Resolvido': 2 };
  const sorted = [...appState.allOccurrences].sort((a, b) => order[a.status] - order[b.status]);

  sorted.forEach(occ => {
    const card = document.createElement('div'); card.className = 'occ-card-item';
    let sb3 = `<span class="badge badge-indigo">${occ.status}</span>`;
    if (occ.status === 'Em Manutenção') sb3 = `<span class="badge badge-orange blink-fast"><i data-lucide="wrench"></i> ${occ.status}</span>`;
    if (occ.status === 'Resolvido')     sb3 = `<span class="badge badge-success"><i data-lucide="check"></i> ${occ.status}</span>`;

    let actionHTML = '';
    if (appState.activeProfile === 'sindico' && occ.status !== 'Resolvido') {
      actionHTML = `<div class="sindico-action-pill">
        ${occ.status === 'Aguardando' ? `<button class="btn btn-outline btn-sm btn-action-status" data-id="${occ.id}" data-action="manutencao"><i data-lucide="wrench"></i> Atender</button>` : ''}
        <button class="btn btn-primary btn-sm btn-action-status" data-id="${occ.id}" data-action="resolver"><i data-lucide="check"></i> Concluir</button>
      </div>`;
    }
    card.innerHTML = `
      <div class="occ-card-header"><div class="occ-title-box"><h5>${occ.category}</h5><span><i data-lucide="map-pin"></i> ${occ.location}</span></div>${sb3}</div>
      <div class="occ-body"><p>${occ.description}</p></div>
      <div class="occ-footer-actions"><div class="occ-meta-unit"><span><i data-lucide="user"></i> Autor: ${occ.unit}</span><span style="margin-left:10px;"><i data-lucide="calendar"></i> ${occ.date}</span></div>${actionHTML || (occ.hasPhoto ? '<span class="badge badge-cyan btn-sm"><i data-lucide="image"></i> Foto Anexada</span>' : '')}</div>`;
    container.appendChild(card);
  });
  lucide.createIcons();
  initOccurrencesActions();
}

function initOccurrencesActions() {
  document.querySelectorAll('.btn-action-status').forEach(btn => {
    btn.addEventListener('click', () => {
      const id     = btn.getAttribute('data-id');
      const action = btn.getAttribute('data-action');
      const occ    = appState.allOccurrences.find(o => o.id === id);
      if (!occ) return;
      playSound('success');
      const newStatus = action === 'manutencao' ? 'Em Manutenção' : 'Resolvido';
      occ.status = newStatus;
      showToast(`Ocorrência "${occ.category}" → "${newStatus}".`, 'success');
      renderMyOccurrences();
      renderAllOccurrences();
      dbUpdateOccurrenceStatus(id, newStatus);
    });
  });
}

let simulatedPhotoAttached = false;

function initOcorrenciaForm() {
  const selectCat   = document.getElementById('occ-category');
  const inputLoc    = document.getElementById('occ-location');
  const textDesc    = document.getElementById('occ-description');
  const uploadArea  = document.getElementById('simulated-upload');
  const uploadStatus= document.getElementById('upload-status');
  const form        = document.getElementById('form-ocorrencia');
  simulatedPhotoAttached = false;

  uploadArea.addEventListener('click', () => {
    playSound('success'); simulatedPhotoAttached = true;
    uploadArea.style.borderColor      = 'var(--color-cyan)';
    uploadArea.style.backgroundColor  = 'rgba(0,230,245,0.03)';
    uploadStatus.innerHTML = `<strong>Foto_Evidencia.jpg</strong> anexada com sucesso!`;
    showToast('Foto anexada ao chamado!', 'success');
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const newOcc = {
      id: 'occ-' + Date.now(),
      category: selectCat.value,
      location: inputLoc.value.trim(),
      description: textDesc.value.trim(),
      date: new Date().toLocaleDateString('pt-BR'),
      status: 'Aguardando',
      hasPhoto: simulatedPhotoAttached,
      unit: appState.userUnit
    };
    appState.allOccurrences.unshift(newOcc);
    renderMyOccurrences();
    renderAllOccurrences();
    form.reset();
    simulatedPhotoAttached = false;
    uploadArea.style.borderColor     = 'var(--border-glass)';
    uploadArea.style.backgroundColor = 'transparent';
    uploadStatus.textContent = 'Clique para simular o envio de uma foto';
    showToast('Ocorrência registrada! O síndico analisará o problema.', 'success');
    dbInsertOccurrence(newOcc);
  });
}

// ============================================================
// LEITURAS DE CONSUMO (MORADOR)
// ============================================================
function getPreviousReadingForUnit(unit, currentMonth) {
  const hist = appState.readingsHistory.filter(h => h.unit === unit && h.month !== currentMonth);
  if (hist.length > 0) {
    hist.sort((a, b) => b.waterReading - a.waterReading);
    return { water: hist[0].waterReading, gas: hist[0].gasReading };
  }
  return SEED_PREVIOUS_READINGS[unit] || { water: 0, gas: 0 };
}

function populateResidentMonthSelect() {
  const sel = document.getElementById('select-resident-month');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '';
  ALL_YEAR_MONTHS.forEach(m => { const o = document.createElement('option'); o.value = m; o.textContent = m; sel.appendChild(o); });
  sel.value = ALL_YEAR_MONTHS.includes(cur) ? cur : 'Junho/2026';
}

function renderResidentConsumption() {
  const unit = appState.activeProfile === 'sindico' ? 'Apto 102' : appState.userUnit;
  const titleEl = document.getElementById('dash-consumption-unit-title');
  if (titleEl) titleEl.textContent = `Meu Consumo (${unit})`;
  populateResidentMonthSelect();
  const sel   = document.getElementById('select-resident-month');
  const month = sel ? sel.value : 'Junho/2026';
  const rec   = appState.readingsHistory.find(h => h.unit === unit && h.month === month);

  const wEl = document.getElementById('dash-water-cost');
  const wBr = document.getElementById('dash-water-bar');
  const wDsc= document.getElementById('dash-water-desc');
  const gEl = document.getElementById('dash-gas-cost');
  const gBr = document.getElementById('dash-gas-bar');
  const gDsc= document.getElementById('dash-gas-desc');

  if (!rec) {
    wEl.textContent = 'Pendente'; wBr.style.width = '0%';
    wDsc.innerHTML = `<i data-lucide="clock" style="width:11px;height:11px;"></i> Leituras de ${month} pendentes.`;
    gEl.textContent = 'Pendente'; gBr.style.width = '0%';
    gDsc.innerHTML = `<i data-lucide="clock" style="width:11px;height:11px;"></i> Leituras de ${month} pendentes.`;
    lucide.createIcons(); return;
  }
  if (rec.isInitial) {
    wEl.textContent = 'R$ 0,00'; wBr.style.width = '0%';
    wDsc.innerHTML = `<i data-lucide="info" style="width:11px;height:11px;"></i> 1º Lançamento: <strong>${rec.waterReading.toFixed(3)} m³</strong> (Inicial)`;
    gEl.textContent = 'R$ 0,00'; gBr.style.width = '0%';
    gDsc.innerHTML = `<i data-lucide="info" style="width:11px;height:11px;"></i> 1º Lançamento: <strong>${rec.gasReading.toFixed(3)} m³</strong> (Inicial)`;
  } else {
    wEl.textContent = `R$ ${rec.waterCost.toFixed(2).replace('.', ',')}`;
    wBr.style.width = `${Math.min(100, Math.round((rec.waterConsumption / 10) * 100))}%`;
    wDsc.innerHTML = `<i data-lucide="activity" style="width:11px;height:11px;"></i> Consumo: <strong>${rec.waterConsumption.toFixed(3)} m³</strong>`;
    gEl.textContent = `R$ ${rec.gasCost.toFixed(2).replace('.', ',')}`;
    gBr.style.width = `${Math.min(100, Math.round((rec.gasConsumption / 5) * 100))}%`;
    gDsc.innerHTML = `<i data-lucide="activity" style="width:11px;height:11px;"></i> Consumo: <strong>${rec.gasConsumption.toFixed(3)} m³</strong>`;
  }
  lucide.createIcons();
}

// ============================================================
// LANÇAMENTO DE LEITURAS (SÍNDICO)
// ============================================================
let selectedUnitForReadings = '';

function initSindicoReadingsManager() {
  const unitBtns    = document.querySelectorAll('.unit-btn');
  const form        = document.getElementById('form-submit-readings');
  const placeholder = document.getElementById('readings-form-placeholder');
  const formTitle   = document.getElementById('form-readings-title');
  const inWater     = document.getElementById('input-read-water');
  const inGas       = document.getElementById('input-read-gas');
  const inMonth     = document.getElementById('input-read-month');
  const inInitial   = document.getElementById('input-read-initial');
  const lblPW       = document.getElementById('lbl-prev-water');
  const lblPG       = document.getElementById('lbl-prev-gas');
  const lblWC       = document.getElementById('lbl-water-consumed');
  const lblWCost    = document.getElementById('lbl-water-cost-calc');
  const lblGC       = document.getElementById('lbl-gas-consumed');
  const lblGCost    = document.getElementById('lbl-gas-cost-calc');

  function updateDots() {
    unitBtns.forEach(btn => {
      const has = appState.readingsHistory.some(h => h.unit === btn.getAttribute('data-unit') && h.month === inMonth.value);
      btn.classList.toggle('launched', has);
    });
  }
  updateDots();

  unitBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      playSound('click');
      selectedUnitForReadings = btn.getAttribute('data-unit');
      unitBtns.forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      placeholder.style.display = 'none';
      form.style.display = 'flex';
      formTitle.textContent = `Lançar Leituras — ${selectedUnitForReadings}`;
      const prev = getPreviousReadingForUnit(selectedUnitForReadings, inMonth.value);
      lblPW.textContent = `${prev.water.toFixed(3)} m³`;
      lblPG.textContent = `${prev.gas.toFixed(3)} m³`;
      const cur = appState.readingsHistory.find(h => h.unit === selectedUnitForReadings && h.month === inMonth.value);
      if (cur) { inWater.value = cur.waterReading; inGas.value = cur.gasReading; inInitial.checked = cur.isInitial; }
      else { inWater.value = ''; inGas.value = ''; inInitial.checked = false; }
      calcLive();
    });
  });

  function calcLive() {
    if (!selectedUnitForReadings) return;
    const isInit = inInitial.checked;
    const prev   = isInit ? { water: parseFloat(inWater.value) || 0, gas: parseFloat(inGas.value) || 0 }
                          : getPreviousReadingForUnit(selectedUnitForReadings, inMonth.value);
    const cW = parseFloat(inWater.value) || 0, cG = parseFloat(inGas.value) || 0;
    const wC = isInit ? 0 : Math.max(0, cW - prev.water);
    const gC = isInit ? 0 : Math.max(0, cG - prev.gas);
    lblPW.textContent    = `${prev.water.toFixed(3)} m³`;
    lblPG.textContent    = `${prev.gas.toFixed(3)} m³`;
    lblWC.textContent    = `${wC.toFixed(3)} m³`;
    lblWCost.textContent = `R$ ${(wC * CONSUMPTION_RATES.water).toFixed(2).replace('.', ',')}`;
    lblGC.textContent    = `${gC.toFixed(3)} m³`;
    lblGCost.textContent = `R$ ${(gC * CONSUMPTION_RATES.gas).toFixed(2).replace('.', ',')}`;
  }

  inWater.addEventListener('input', calcLive);
  inGas.addEventListener('input', calcLive);
  inInitial.addEventListener('change', calcLive);
  inMonth.addEventListener('change', () => { updateDots(); document.querySelector('.unit-btn.selected')?.click(); });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!selectedUnitForReadings) return;
    const cW      = parseFloat(inWater.value);
    const cG      = parseFloat(inGas.value);
    const month   = inMonth.value;
    const isInit  = inInitial.checked;
    let wPrev = cW, gPrev = cG, wCons = 0, gCons = 0, wCost = 0, gCost = 0, total = 0;
    if (!isInit) {
      const prev = getPreviousReadingForUnit(selectedUnitForReadings, month);
      if (cW < prev.water) { showToast(`Leitura de água menor que anterior (${prev.water.toFixed(3)} m³).`, 'warning'); return; }
      if (cG < prev.gas)   { showToast(`Leitura de gás menor que anterior (${prev.gas.toFixed(3)} m³).`, 'warning'); return; }
      wPrev = prev.water; gPrev = prev.gas;
      wCons = cW - prev.water; gCons = cG - prev.gas;
      wCost = wCons * CONSUMPTION_RATES.water; gCost = gCons * CONSUMPTION_RATES.gas;
      total = wCost + gCost;
    }
    const newRec = { unit: selectedUnitForReadings, month, waterReading: cW, waterPrevious: wPrev, waterConsumption: wCons, waterCost: wCost, gasReading: cG, gasPrevious: gPrev, gasConsumption: gCons, gasCost: gCost, totalCost: total, isInitial: isInit };
    const idx = appState.readingsHistory.findIndex(h => h.unit === selectedUnitForReadings && h.month === month);
    if (idx >= 0) { newRec._dbId = appState.readingsHistory[idx]._dbId; appState.readingsHistory[idx] = newRec; }
    else { appState.readingsHistory.push(newRec); }
    updateDots();
    renderResidentConsumption();
    renderReadingsReport();
    showToast(`Leituras do ${selectedUnitForReadings} salvas em ${month}!`, 'success');
    dbUpsertReading(newRec);
    const allBtns = Array.from(unitBtns);
    const cur = allBtns.findIndex(b => b.getAttribute('data-unit') === selectedUnitForReadings);
    setTimeout(() => allBtns[(cur + 1) % allBtns.length].click(), 800);
  });
}

function renderReadingsReport() {
  const tbody = document.getElementById('table-readings-report-body');
  const fSel  = document.getElementById('filter-report-month');
  if (!tbody || !fSel) return;
  const curF = fSel.value;
  fSel.innerHTML = '<option value="Todos">Todos os Prazos</option>';
  ALL_YEAR_MONTHS.forEach(m => { const o = document.createElement('option'); o.value = m; o.textContent = m; fSel.appendChild(o); });
  fSel.value = (curF === 'Todos' || ALL_YEAR_MONTHS.includes(curF)) ? curF : 'Todos';
  const filtered = appState.readingsHistory.filter(h => fSel.value === 'Todos' || h.month === fSel.value);
  filtered.sort((a, b) => { if (a.month !== b.month) return ALL_YEAR_MONTHS.indexOf(b.month) - ALL_YEAR_MONTHS.indexOf(a.month); return a.unit.localeCompare(b.unit); });
  tbody.innerHTML = '';
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted" style="padding:30px 0;font-size:0.76rem;"><i data-lucide="file-warning" style="width:20px;height:20px;margin-bottom:4px;display:block;margin:auto;color:var(--text-muted);"></i>Nenhuma leitura lançada.</td></tr>`;
    lucide.createIcons(); return;
  }
  filtered.forEach(row => {
    const tr = document.createElement('tr');
    tr.className = 'report-row-hover';
    tr.style.cssText = 'border-bottom:1px solid var(--border-glass);transition:var(--transition-smooth);';
    const badge = row.isInitial
      ? '<span class="badge badge-indigo btn-sm" style="font-size:0.62rem;padding:1px 4px;">Inicial</span>'
      : '<span class="badge badge-success btn-sm" style="font-size:0.62rem;padding:1px 4px;">Regular</span>';
    tr.innerHTML = `
      <td style="padding:10px 8px;font-weight:600;color:var(--text-secondary);">${row.month}</td>
      <td style="padding:10px 8px;font-weight:700;color:#fff;">${row.unit}</td>
      <td style="padding:10px 8px;">${row.waterReading.toFixed(3)} m³</td>
      <td style="padding:10px 8px;color:var(--text-muted);">${row.waterConsumption.toFixed(3)} m³</td>
      <td style="padding:10px 8px;font-weight:600;color:var(--color-cyan);">R$ ${row.waterCost.toFixed(2).replace('.', ',')}</td>
      <td style="padding:10px 8px;">${row.gasReading.toFixed(3)} m³</td>
      <td style="padding:10px 8px;color:var(--text-muted);">${row.gasConsumption.toFixed(3)} m³</td>
      <td style="padding:10px 8px;font-weight:600;color:var(--color-orange);">R$ ${row.gasCost.toFixed(2).replace('.', ',')}</td>
      <td style="padding:10px 8px;text-align:right;font-weight:700;color:#fff;">R$ ${row.totalCost.toFixed(2).replace('.', ',')}</td>
      <td style="padding:10px 8px;text-align:center;">${badge}</td>`;
    tbody.appendChild(tr);
  });
  lucide.createIcons();
}

// ============================================================
// ENQUETES / VOTAÇÕES
// ============================================================
function renderPolls() {
  const container = document.getElementById('polls-container');
  if (!container) return;
  container.innerHTML = '';
  appState.polls.forEach((poll, pi) => {
    const voted = poll.votedOption !== null;
    let opts = '';
    if (!voted) {
      poll.options.forEach((opt, oi) => {
        opts += `<button class="poll-option-btn" data-poll="${pi}" data-option="${oi}"><span>${opt}</span><i data-lucide="circle-dot" class="text-muted"></i></button>`;
      });
    } else {
      poll.options.forEach((opt, oi) => {
        const pct = poll.totalVotes > 0 ? Math.round((poll.votes[oi] / poll.totalVotes) * 100) : 0;
        const isMe = poll.votedOption === oi;
        opts += `<div class="poll-voted-stats"><div class="poll-stat-row"><strong>${opt} ${isMe ? '<span class="badge badge-success btn-sm">Seu Voto</span>' : ''}</strong><span>${pct}% (${poll.votes[oi]} votos)</span></div><div class="poll-bar-container"><div class="poll-bar" style="width:${pct}%;"></div></div></div>`;
      });
    }
    const box = document.createElement('div'); box.className = 'poll-box';
    box.innerHTML = `
      <h5 class="poll-question">${poll.question}</h5>
      <div class="poll-options">${opts}</div>
      <div class="poll-footer"><span><i data-lucide="users-2"></i> Total: ${poll.totalVotes} votantes</span><span>${voted ? 'Voto computado ✓' : 'Votação encerra em: 10/06'}</span></div>`;
    container.appendChild(box);
  });
  lucide.createIcons();
  document.querySelectorAll('.poll-option-btn').forEach(btn => {
    btn.addEventListener('click', () => submitVote(parseInt(btn.getAttribute('data-poll')), parseInt(btn.getAttribute('data-option'))));
  });
}

function submitVote(pi, oi) {
  const poll = appState.polls[pi];
  if (!poll || poll.votedOption !== null) return;
  poll.votes[oi]++; poll.totalVotes++; poll.votedOption = oi;
  renderPolls();
  showToast('Voto computado! Obrigado por participar.', 'success');
  dbVotePoll(poll.id, oi);
}

// ============================================================
// COFRE DE DOCUMENTOS
// ============================================================
function initDocumentDownloads() {
  const modal    = document.getElementById('doc-modal');
  const mTitle   = document.getElementById('modal-title');
  const mMsg     = document.getElementById('modal-message');
  const mBar     = document.getElementById('download-progress');
  const btnClose = document.getElementById('btn-close-modal');
  document.querySelectorAll('.btn-download-sim').forEach(btn => {
    btn.addEventListener('click', () => {
      const fn = btn.getAttribute('data-file');
      modal.classList.add('active');
      mTitle.textContent = 'Baixando Documento'; mMsg.textContent = `Iniciando download de "${fn}"...`; mBar.style.width = '0%';
      playSound('click');
      let pct = 0;
      const iv = setInterval(() => {
        pct += 10; mBar.style.width = `${pct}%`;
        if (pct === 30) mMsg.textContent = 'Buscando arquivo nos servidores...';
        if (pct === 70) mMsg.textContent = 'Validando assinatura digital...';
        if (pct >= 100) { clearInterval(iv); mMsg.textContent = `"${fn}" salvo com sucesso!`; playSound('success'); setTimeout(() => modal.classList.remove('active'), 1500); }
      }, 250);
    });
  });
  btnClose.addEventListener('click', () => modal.classList.remove('active'));
}

// ============================================================
// FÓRUM COMUNITÁRIO
// ============================================================
function renderForumPosts(filter = 'all') {
  const container = document.getElementById('forum-posts-container');
  if (!container) return;
  container.innerHTML = '';
  const posts = appState.forumPosts.filter(p => filter === 'all' || p.category === filter);
  if (posts.length === 0) {
    container.innerHTML = `<div class="card glass-card text-center text-muted pad-40"><i data-lucide="message-square-off" style="width:38px;height:38px;margin-bottom:8px;"></i><p>Nenhuma postagem encontrada.</p></div>`;
    lucide.createIcons(); return;
  }
  posts.forEach(post => {
    const card = document.createElement('div'); card.className = 'forum-post-card';
    const comments = post.comments.map(c => `<div class="comment-item"><div class="comment-header"><strong>${c.author}</strong><span>${c.date}</span></div><p>${c.content}</p></div>`).join('');
    const catCls = { 'Ocorrência': 'badge-alert', 'Achados': 'badge-cyan', 'Sugestão': 'badge-success' }[post.category] || 'badge-indigo';
    card.innerHTML = `
      <div class="post-card-header"><div class="post-author-box"><div class="author-avatar"><i data-lucide="user"></i></div><div class="author-info"><h5>${post.author}</h5><span>${post.date}</span></div></div><span class="badge ${catCls}">${post.category}</span></div>
      <div class="post-card-body"><h4>${post.title}</h4><p>${post.content}</p></div>
      <div class="post-card-footer"><div class="post-actions">
        <button class="action-btn btn-like ${post.liked ? 'liked' : ''}" data-id="${post.id}"><i data-lucide="heart"></i><span>${post.likes} Curtidas</span></button>
        <button class="action-btn btn-toggle-comments" data-id="${post.id}"><i data-lucide="message-square"></i><span>${post.comments.length} Comentários</span></button>
      </div></div>
      <div class="post-comments-section" id="comments-${post.id}">
        <div class="comment-list">${comments || '<p class="text-muted text-center" style="font-size:0.72rem;padding:10px 0;">Nenhum comentário. Comece a conversa!</p>'}</div>
        <form class="comment-form" data-post-id="${post.id}"><input type="text" placeholder="Escreva um comentário cordial..." required><button type="submit" class="btn btn-outline btn-sm"><i data-lucide="send"></i> Enviar</button></form>
      </div>`;
    container.appendChild(card);
  });
  lucide.createIcons();
  initForumCardActions();
}

function initForumCardActions() {
  document.querySelectorAll('.btn-like').forEach(btn => {
    btn.addEventListener('click', () => {
      const post = appState.forumPosts.find(p => p.id === btn.getAttribute('data-id'));
      if (!post) return;
      playSound('click');
      post.liked ? (post.likes--, post.liked = false) : (post.likes++, post.liked = true);
      renderForumPosts(document.querySelector('.filter-btn.active')?.getAttribute('data-filter') || 'all');
      dbUpdateForumPost(post);
    });
  });
  document.querySelectorAll('.btn-toggle-comments').forEach(btn => {
    btn.addEventListener('click', () => { playSound('click'); document.getElementById(`comments-${btn.getAttribute('data-id')}`)?.classList.toggle('active'); });
  });
  document.querySelectorAll('.comment-form').forEach(form => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const postId = form.getAttribute('data-post-id');
      const input  = form.querySelector('input');
      const text   = input.value.trim();
      if (!text) return;
      const post = appState.forumPosts.find(p => p.id === postId);
      if (!post) return;
      post.comments.push({
        author: appState.activeProfile === 'sindico' ? 'Síndico (Administração)' : `${appState.userName} (${appState.userUnit})`,
        content: text,
        date: new Date().toLocaleString('pt-BR').substring(0, 16)
      });
      input.value = '';
      const f = document.querySelector('.filter-btn.active')?.getAttribute('data-filter') || 'all';
      renderForumPosts(f);
      document.getElementById(`comments-${postId}`)?.classList.add('active');
      showToast('Comentário publicado!', 'success');
      dbUpdateForumPost(post);
    });
  });
}

function initForumForm() {
  const form = document.getElementById('form-forum-post');
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      playSound('click');
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderForumPosts(btn.getAttribute('data-filter'));
    });
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const cat     = document.getElementById('post-category').value;
    const title   = document.getElementById('post-title').value.trim();
    const content = document.getElementById('post-content').value.trim();
    if (!title || !content) return;
    const newPost = {
      id: 'post-' + Date.now(), category: cat, title, content,
      author: appState.activeProfile === 'sindico' ? 'Síndico (Administração)' : `${appState.userName} (${appState.userUnit})`,
      date: new Date().toLocaleString('pt-BR').substring(0, 16),
      likes: 0, liked: false, comments: []
    };
    appState.forumPosts.unshift(newPost);
    form.reset();
    renderForumPosts(document.querySelector('.filter-btn.active')?.getAttribute('data-filter') || 'all');
    showToast('Mensagem publicada no fórum!', 'success');
    dbInsertForumPost(newPost);
  });
}

// ============================================================
// PAINEL DO SÍNDICO
// ============================================================
function initSindicoPanel() {
  // --- OTIS: revelar/copiar senha ---
  const btnOtisEye = document.getElementById('btn-toggle-otis-pass');
  const otisPassEl = document.getElementById('otis-password');
  const eyeIcon    = document.getElementById('otis-pass-eye');
  let visibleOtis = false;
  btnOtisEye.addEventListener('click', () => {
    playSound('click'); visibleOtis = !visibleOtis;
    otisPassEl.textContent = visibleOtis ? 'Mediterraneo01@' : '••••••••••••••';
    otisPassEl.classList.toggle('masked-pass', !visibleOtis);
    eyeIcon.setAttribute('data-lucide', visibleOtis ? 'eye-off' : 'eye');
    lucide.createIcons();
  });
  document.getElementById('btn-copy-otis-pass').addEventListener('click', () => {
    navigator.clipboard.writeText('Mediterraneo01@').then(() => showToast('Senha da Otis copiada!', 'success')).catch(() => showToast('Erro ao copiar.', 'warning'));
  });

  // --- CELESC: revelar/copiar senha ---
  const btnCelescEye = document.getElementById('btn-toggle-celesc-pass');
  const celescPassEl = document.getElementById('celesc-password');
  const celescEyeIcon = document.getElementById('celesc-pass-eye');
  let visibleCelesc = false;
  if (btnCelescEye) {
    btnCelescEye.addEventListener('click', () => {
      playSound('click'); visibleCelesc = !visibleCelesc;
      celescPassEl.textContent = visibleCelesc ? 'Salm@o507' : '••••••••••';
      celescPassEl.classList.toggle('masked-pass', !visibleCelesc);
      celescEyeIcon.setAttribute('data-lucide', visibleCelesc ? 'eye-off' : 'eye');
      lucide.createIcons();
    });
  }
  const btnCopyCelesc = document.getElementById('btn-copy-celesc-pass');
  if (btnCopyCelesc) {
    btnCopyCelesc.addEventListener('click', () => {
      navigator.clipboard.writeText('Salm@o507').then(() => showToast('Senha da CELESC copiada!', 'success')).catch(() => showToast('Erro ao copiar.', 'warning'));
    });
  }

  // --- SUPABASE: revelar/copiar senha ---
  const btnSupabaseEye  = document.getElementById('btn-toggle-supabase-pass');
  const supabasePassEl  = document.getElementById('supabase-password');
  const supabaseEyeIcon = document.getElementById('supabase-pass-eye');
  let visibleSupabase = false;
  if (btnSupabaseEye) {
    btnSupabaseEye.addEventListener('click', () => {
      playSound('click'); visibleSupabase = !visibleSupabase;
      supabasePassEl.textContent = visibleSupabase ? 't+Y_EPK%d%#$v8h' : '••••••••••••••';
      supabasePassEl.classList.toggle('masked-pass', !visibleSupabase);
      supabaseEyeIcon.setAttribute('data-lucide', visibleSupabase ? 'eye-off' : 'eye');
      lucide.createIcons();
    });
  }
  const btnCopySupabase = document.getElementById('btn-copy-supabase-pass');
  if (btnCopySupabase) {
    btnCopySupabase.addEventListener('click', () => {
      navigator.clipboard.writeText('t+Y_EPK%d%#$v8h').then(() => showToast('Senha do Supabase copiada!', 'success')).catch(() => showToast('Erro ao copiar.', 'warning'));
    });
  }

  document.querySelectorAll('.btn-whatsapp-request').forEach(btn => {
    btn.addEventListener('click', () => {
      const provider = btn.getAttribute('data-provider');
      const phone    = btn.getAttribute('data-phone');
      const msg = provider === 'Celesc'
        ? 'Olá, sou o síndico do Condomínio Mar Mediterrâneo (CNPJ 26.389.372/0001-45). Gostaria de solicitar a segunda via da fatura de energia das áreas comuns deste mês. Obrigado!'
        : 'Olá, sou o síndico do Condomínio Residencial Mar Mediterrâneo (CNPJ 26.389.372/0001-45). Gostaria de solicitar a segunda via da fatura de água deste mês. Obrigado!';
      showToast(`Abrindo WhatsApp com a ${provider}...`, 'success');
      setTimeout(() => window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank'), 1000);
    });
  });
}

// ============================================================
// MISSÕES OPERACIONAIS
// ============================================================
let currentMissionsTab = 'semanal';
let selectedMissionForDetails = '';

function formatDateBR(ds) {
  if (!ds || !ds.includes('-')) return ds || '';
  const [y, m, d] = ds.split('-');
  const months = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const mi = parseInt(m) - 1;
  return mi >= 0 && mi < 12 ? `${d} de ${months[mi]} de ${y}` : `${d}/${m}/${y}`;
}

function renderMissions(filter = 'semanal') {
  const container = document.getElementById('sindico-missions-list');
  if (!container) return;
  container.innerHTML = '';
  currentMissionsTab = filter;
  const filtered = appState.missions.filter(m => {
    if (filter === 'semanal') return m.recurrence === 'semanal' || m.recurrence === 'quinzenal';
    if (filter === 'mensal')  return m.recurrence === 'mensal'  || m.recurrence === 'semestral' || m.recurrence === 'personalizado';
    if (filter === 'anual')   return m.recurrence === 'anual';
    return false;
  });
  if (filtered.length === 0) {
    container.innerHTML = `<div class="no-data" style="padding:20px 0;"><i data-lucide="clipboard-check" style="width:24px;height:24px;color:var(--text-muted);margin-bottom:6px;"></i><p style="font-size:0.78rem;">Nenhuma missão nesta categoria.</p></div>`;
    lucide.createIcons(); return;
  }
  filtered.sort((a, b) => (a.status === 'concluido' ? 1 : 0) - (b.status === 'concluido' ? 1 : 0));
  const recL = { semanal:'Semanal', quinzenal:'Quinzenal', mensal:'Mensal', semestral:'Semestral', anual:'Anual' };
  filtered.forEach(m => {
    const row = document.createElement('div');
    row.className = `mission-item-row ${m.status === 'concluido' ? 'completed' : ''}`;
    row.innerHTML = `
      <div class="mission-checkbox" data-id="${m.id}" title="Marcar/Desmarcar"><i data-lucide="check"></i></div>
      <div class="mission-details-click" data-id="${m.id}">
        <span class="mission-title-text">${m.title}</span>
        <div class="mission-meta-info">
          <span><i data-lucide="calendar"></i> Prazo: ${formatDateBR(m.dueDate)}</span>
          <span><i data-lucide="refresh-cw" class="text-indigo" style="width:10px;height:10px;"></i> ${recL[m.recurrence] || m.customRecurrence || 'Personalizado'}</span>
        </div>
      </div>
      <div class="mission-actions-box">
        <button class="btn-mission-action btn-mission-open" data-id="${m.id}" title="Detalhes"><i data-lucide="eye" style="width:14px;height:14px;"></i></button>
        <button class="btn-mission-action btn-mission-delete" data-id="${m.id}" title="Excluir"><i data-lucide="trash-2" style="width:14px;height:14px;"></i></button>
      </div>`;
    container.appendChild(row);
  });
  lucide.createIcons();
  initMissionsItemEvents();
}

function initMissionsItemEvents() {
  document.querySelectorAll('.mission-checkbox').forEach(box => {
    box.addEventListener('click', (e) => {
      e.stopPropagation();
      const m = appState.missions.find(x => x.id === box.getAttribute('data-id'));
      if (!m) return;
      if (m.status === 'pendente') { m.status = 'concluido'; playSound('success'); showToast(`"${m.title}" concluída!`, 'success'); }
      else { m.status = 'pendente'; playSound('warning'); showToast(`"${m.title}" reaberta.`, 'indigo'); }
      renderMissions(currentMissionsTab);
      dbUpdateMission(m);
    });
  });
  document.querySelectorAll('.mission-details-click, .btn-mission-open').forEach(el => {
    el.addEventListener('click', () => openMissionDetails(el.getAttribute('data-id')));
  });
  document.querySelectorAll('.btn-mission-delete').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-id');
      const m  = appState.missions.find(x => x.id === id);
      if (!m) return;
      playSound('warning');
      appState.missions = appState.missions.filter(x => x.id !== id);
      showToast(`"${m.title}" excluída.`, 'success');
      renderMissions(currentMissionsTab);
      dbDeleteMission(id);
    });
  });
}

function openMissionDetails(id) {
  const m = appState.missions.find(x => x.id === id);
  if (!m) return;
  selectedMissionForDetails = id;
  playSound('click');
  document.getElementById('det-mission-title').textContent = m.title;
  document.getElementById('det-mission-desc').textContent  = m.description;
  document.getElementById('det-mission-due').textContent   = formatDateBR(m.dueDate);
  const statusEl = document.getElementById('det-mission-status');
  statusEl.textContent = m.status === 'concluido' ? 'Cumprida' : 'Pendente';
  statusEl.style.color = m.status === 'concluido' ? 'var(--color-emerald)' : 'var(--color-orange)';
  const recL = { semanal:'SEMANAL', quinzenal:'QUINZENAL', mensal:'MENSAL', semestral:'SEMESTRAL', anual:'ANUAL' };
  document.getElementById('det-mission-badge').textContent = recL[m.recurrence] || (m.customRecurrence || 'PERSONALIZADO').toUpperCase();
  const wb  = document.getElementById('det-recurrence-warning-box');
  const btn = document.getElementById('btn-toggle-mission-recurrence');
  wb.style.display = m.isRecurring ? 'flex' : 'none';
  btn.innerHTML = m.isRecurring ? `<i data-lucide="refresh-cw-off"></i> Parar Recorrência` : `<i data-lucide="refresh-cw"></i> Ativar Recorrência`;
  document.getElementById('modal-mission-details').classList.add('active');
  lucide.createIcons();
}

function initMissionsManager() {
  const tabBtns       = document.querySelectorAll('.mission-tab-btn');
  const btnOpenAdd    = document.getElementById('btn-open-add-mission-modal');
  const btnCloseAdd   = document.getElementById('btn-close-add-mission-modal');
  const btnCloseDet   = document.getElementById('btn-close-mission-details-modal');
  const modalAdd      = document.getElementById('modal-add-mission');
  const modalDet      = document.getElementById('modal-mission-details');
  const formAdd       = document.getElementById('form-add-mission');
  const selRec        = document.getElementById('mission-recurrence');
  const customBox     = document.getElementById('mission-custom-recurrence-box');
  const customInput   = document.getElementById('mission-custom-recurrence-input');
  if (!btnOpenAdd) return;

  selRec.addEventListener('change', () => {
    const is = selRec.value === 'personalizado';
    customBox.style.display  = is ? 'block' : 'none';
    customInput.required     = is;
    if (!is) customInput.value = '';
  });
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      playSound('click');
      tabBtns.forEach(b => { b.classList.remove('active'); b.style.borderColor = 'transparent'; b.style.boxShadow = 'none'; b.style.color = 'var(--text-secondary)'; });
      btn.classList.add('active'); btn.style.borderColor = 'var(--color-indigo)'; btn.style.boxShadow = '0 0 10px rgba(88,77,255,0.15)'; btn.style.color = 'var(--text-primary)';
      renderMissions(btn.getAttribute('data-tab'));
    });
  });
  btnOpenAdd.addEventListener('click',  () => { playSound('click'); modalAdd.classList.add('active'); });
  btnCloseAdd.addEventListener('click', () => modalAdd.classList.remove('active'));
  btnCloseDet.addEventListener('click', () => modalDet.classList.remove('active'));

  formAdd.addEventListener('submit', (e) => {
    e.preventDefault();
    const title   = document.getElementById('mission-title').value.trim();
    const desc    = document.getElementById('mission-desc').value.trim();
    const rec     = selRec.value;
    const dueDate = document.getElementById('mission-due-date').value;
    const isRec   = document.getElementById('mission-is-recurring').checked;
    const custom  = customInput.value.trim();
    if (!title || !desc || !dueDate) return;
    const nm = { id: 'miss-' + Date.now(), title, description: desc, recurrence: rec, isRecurring: isRec, status: 'pendente', dueDate, customRecurrence: rec === 'personalizado' ? custom : '' };
    appState.missions.unshift(nm);
    playSound('success'); showToast(`Missão "${title}" criada!`, 'success');
    modalAdd.classList.remove('active'); formAdd.reset(); customBox.style.display = 'none';
    const tabMap = { mensal: 'mensal', semestral: 'mensal', personalizado: 'mensal', anual: 'anual' };
    document.querySelector(`.mission-tab-btn[data-tab="${tabMap[rec] || 'semanal'}"]`)?.click();
    dbInsertMission(nm);
  });

  document.getElementById('btn-toggle-mission-recurrence').addEventListener('click', () => {
    const m = appState.missions.find(x => x.id === selectedMissionForDetails);
    if (!m) return;
    playSound('click'); m.isRecurring = !m.isRecurring;
    showToast(m.isRecurring ? 'Recorrência ativada!' : 'Recorrência desativada.', 'indigo');
    openMissionDetails(selectedMissionForDetails);
    renderMissions(currentMissionsTab);
    dbUpdateMission(m);
  });

  document.getElementById('btn-complete-mission-details').addEventListener('click', () => {
    const m = appState.missions.find(x => x.id === selectedMissionForDetails);
    if (!m) return;
    m.status = 'concluido'; playSound('success');
    showToast(`"${m.title}" concluída!`, 'success');
    modalDet.classList.remove('active');
    renderMissions(currentMissionsTab);
    dbUpdateMission(m);
  });
}

// ============================================================
// CONTAS A PAGAR
// ============================================================
function renderPayments() {
  const lbl  = document.getElementById('lbl-payments-progress');
  const bar  = document.getElementById('payments-progress-bar');
  if (!lbl || !bar) return;
  const keys = Object.keys(appState.payments);
  let paid = 0;
  keys.forEach(k => {
    const ip    = appState.payments[k];
    const row   = document.querySelector(`.payment-item-row[data-id="${k}"]`);
    const box   = document.querySelector(`.payment-checkbox[data-id="${k}"]`);
    const badge = document.getElementById(`badge-pay-${k}`);
    const icon  = box?.querySelector('i');
    if (row && box && badge) {
      if (ip) {
        paid++; row.classList.add('completed');
        badge.className = 'badge badge-success'; badge.textContent = 'Pago';
        if (icon) { icon.style.opacity = '1'; icon.style.transform = 'scale(1)'; }
      } else {
        row.classList.remove('completed');
        badge.className = 'badge badge-alert'; badge.textContent = 'Pendente';
        if (icon) { icon.style.opacity = '0'; icon.style.transform = 'scale(0.6)'; }
      }
    }
  });
  lbl.textContent  = `${paid}/${keys.length} Pagas`;
  bar.style.width  = `${Math.round((paid / keys.length) * 100)}%`;
}

function initPaymentsManager() {
  document.querySelectorAll('.payment-checkbox').forEach(box => {
    box.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = box.getAttribute('data-id');
      // Inicializa como false se ainda não existir no estado
      if (appState.payments[id] === undefined) appState.payments[id] = false;
      const ip = !appState.payments[id];
      appState.payments[id] = ip;
      // Persiste localmente como backup (caso o banco não tenha o registro ainda)
      const local = JSON.parse(localStorage.getItem('med_payments') || '{}');
      local[id] = ip;
      localStorage.setItem('med_payments', JSON.stringify(local));
      playSound(ip ? 'success' : 'warning');
      showToast(`Despesa "${id.toUpperCase()}" → ${ip ? 'PAGO ✓' : 'Pendente'}`, ip ? 'success' : 'indigo');
      renderPayments();
      dbUpdatePayment(id, ip);
    });
  });
}

// ============================================================
// PONTO DE ENTRADA — ASYNC
// ============================================================
window.addEventListener('DOMContentLoaded', async () => {
  lucide.createIcons();
  const overlay = document.getElementById('app-loading-overlay');

  try {
    await loadFromSupabase();
  } catch (err) {
    console.error('[SindicoOS] Falha ao conectar ao banco:', err);
    // Continua sem banco (modo offline visual)
    if (overlay) {
      const p = overlay.querySelector('p');
      if (p) p.textContent = 'Modo offline — banco indisponível.';
    }
  }

  // Inicializar todos os módulos
  initRouter();
  startClock();
  initAuthSystem();
  initOcorrenciaForm();
  initDocumentDownloads();
  initForumForm();
  initSindicoPanel();
  initSindicoReadingsManager();
  initMissionsManager();
  initPaymentsManager();

  // Listeners de seletores de mês
  document.getElementById('select-resident-month')?.addEventListener('change', () => { playSound('click'); renderResidentConsumption(); });
  document.getElementById('filter-report-month')?.addEventListener('change', () => { playSound('click'); renderReadingsReport(); });

  // Auth e primeira renderização
  checkAuth();

  // Realtime subscriptions
  setupRealtimeSubscriptions();

  // Remover overlay de carregamento com fade suave
  if (overlay) {
    setTimeout(() => {
      overlay.style.transition = 'opacity 0.6s ease';
      overlay.style.opacity = '0';
      setTimeout(() => overlay.remove(), 600);
    }, 400);
  }
});
