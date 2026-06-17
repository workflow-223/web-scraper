/* ============================================================
   Price Watch Scraper — Browser-based Dashboard
   ============================================================ */

const STORAGE_KEY = 'pricewatch_data';
const DEFAULTS = {
  interval: 30,
  threshold: 0,
  selector: '',
  demoMode: true,
};
const CURRENCY_SYMBOLS = /[$€£¥]/;

// ─── State ──────────────────────────────────────────────────
let state = {
  status: 'idle',              // idle | monitoring | checking | error
  url: '',
  threshold: DEFAULTS.threshold,
  selector: DEFAULTS.selector,
  interval: DEFAULTS.interval,
  demoMode: DEFAULTS.demoMode,
  history: [],
  lastPrice: null,
  errorCount: 0,
  timerId: null,
  countdownId: null,
  secondsUntilNext: 0,
  emailEnabled: false,
  serverUrl: 'http://localhost:5000',
  smtpHost: 'smtp.gmail.com',
  smtpPort: 587,
  smtpTls: true,
  smtpUser: '',
  smtpPassword: '',
  smtpFrom: '',
  smtpTo: '',
};

const $ = (s, p = document) => p.querySelector(s);
const $$ = (s, p = document) => [...p.querySelectorAll(s)];

// ─── Init ───────────────────────────────────────────────────
function init() {
  loadState();
  restoreForm();
  renderStatus();
  renderHistory();
  renderChart();
  bindEvents();
  const mode = state.demoMode ? 'Demo' : 'Live';
  log(`Dashboard ready. ${mode} mode — click Start to begin monitoring.`, 'info');
}

// ─── Persistence ────────────────────────────────────────────
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      Object.assign(state, saved);
      state.status = 'idle';
      state.timerId = null;
      state.countdownId = null;
      state.secondsUntilNext = 0;
    }
  } catch { /* ignore */ }
}

function saveState() {
  try {
    const { timerId, countdownId, secondsUntilNext, ...toSave } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  } catch { /* ignore */ }
}

// ─── Form binding ───────────────────────────────────────────
function restoreForm() {
  $('#url').value = state.url || 'https://example.com/product';
  $('#threshold').value = state.threshold || '';
  $('#selector').value = state.selector || '';
  $('#interval').value = state.interval || DEFAULTS.interval;
  $('#demoMode').checked = state.demoMode;
  $('#emailEnabled').checked = state.emailEnabled;
  $('#serverUrl').value = state.serverUrl;
  $('#smtpHost').value = state.smtpHost;
  $('#smtpPort').value = state.smtpPort;
  $('#smtpTls').checked = state.smtpTls;
  $('#smtpUser').value = state.smtpUser;
  $('#smtpPassword').value = state.smtpPassword;
  $('#smtpFrom').value = state.smtpFrom;
  $('#smtpTo').value = state.smtpTo;
  toggleEmailFields();
}

function readForm() {
  state.url = $('#url').value.trim();
  state.threshold = parseFloat($('#threshold').value) || 0;
  state.selector = $('#selector').value.trim();
  state.interval = parseInt($('#interval').value, 10) || DEFAULTS.interval;
  state.demoMode = $('#demoMode').checked;
  state.emailEnabled = $('#emailEnabled').checked;
  state.serverUrl = $('#serverUrl').value.trim();
  state.smtpHost = $('#smtpHost').value.trim();
  state.smtpPort = parseInt($('#smtpPort').value, 10) || 587;
  state.smtpTls = $('#smtpTls').checked;
  state.smtpUser = $('#smtpUser').value.trim();
  state.smtpPassword = $('#smtpPassword').value.trim();
  state.smtpFrom = $('#smtpFrom').value.trim();
  state.smtpTo = $('#smtpTo').value.trim();
}

function toggleEmailFields() {
  const fields = $('#emailConfigFields');
  if (fields) fields.style.display = state.emailEnabled ? 'block' : 'none';
}

// ─── Events ──────────────────────────────────────────────────
function bindEvents() {
  $('#startBtn').addEventListener('click', startMonitoring);
  $('#stopBtn').addEventListener('click', stopMonitoring);
  $('#clearBtn').addEventListener('click', clearHistory);
  $('#exportBtn').addEventListener('click', exportData);
  $('#importBtn').addEventListener('click', importData);

  $('#demoMode').addEventListener('change', function () {
    state.demoMode = this.checked;
    log(this.checked ? 'Demo mode ON — prices will be simulated' : 'Demo mode OFF — will attempt live fetch (may fail on some sites)', 'info');
    saveState();
  });

  $('#url').addEventListener('input', () => {
    $('#startBtn').disabled = !$('#url').value.trim();
  });

  $('#emailEnabled').addEventListener('change', function () {
    state.emailEnabled = this.checked;
    toggleEmailFields();
    saveState();
  });

  $('#serverUrl').addEventListener('input', () => saveState());
  $('#smtpHost').addEventListener('input', () => saveState());
  $('#smtpPort').addEventListener('input', () => saveState());
  $('#smtpTls').addEventListener('change', () => saveState());
  $('#smtpUser').addEventListener('input', () => saveState());
  $('#smtpPassword').addEventListener('input', () => saveState());
  $('#smtpFrom').addEventListener('input', () => saveState());
  $('#smtpTo').addEventListener('input', () => saveState());

  $('#testEmailBtn').addEventListener('click', testEmailConfig);

  $('#emailHeader').addEventListener('click', function () {
    this.classList.toggle('open');
    $('#emailBody').classList.toggle('open');
  });
}

// ─── Monitoring control ─────────────────────────────────────
function startMonitoring() {
  readForm();
  if (!state.url) return log('Please enter a product URL.', 'error');

  state.status = 'monitoring';
  state.errorCount = 0;
  renderStatus();
  $('#startBtn').disabled = true;
  $('#startBtn').textContent = 'Monitoring…';
  $('#stopBtn').disabled = false;
  saveState();

  if (state.demoMode) {
    log('Demo mode — generating simulated price data every check', 'info');
  } else {
    log(`Started monitoring ${state.url} every ${state.interval} min`, 'success');
  }

  doCheck();
  scheduleNext();
}

function stopMonitoring() {
  if (state.timerId) { clearTimeout(state.timerId); state.timerId = null; }
  if (state.countdownId) { clearInterval(state.countdownId); state.countdownId = null; }
  state.status = 'idle';
  state.secondsUntilNext = 0;
  renderStatus();
  $('#startBtn').disabled = false;
  $('#startBtn').textContent = 'Start Monitoring';
  $('#stopBtn').disabled = true;
  saveState();
  log('Monitoring stopped.', 'warn');
}

function scheduleNext() {
  if (state.countdownId) clearInterval(state.countdownId);
  state.secondsUntilNext = state.interval * 60;
  renderCountdown();

  state.countdownId = setInterval(() => {
    state.secondsUntilNext--;
    renderCountdown();
    if (state.secondsUntilNext <= 0) {
      clearInterval(state.countdownId);
      state.countdownId = null;
    }
  }, 1000);

  state.timerId = setTimeout(() => {
    state.timerId = null;
    if (state.status === 'monitoring') {
      doCheck();
      scheduleNext();
    }
  }, state.interval * 60 * 1000);
}

function renderCountdown() {
  const el = $('#nextCheck');
  if (state.status === 'monitoring' && state.secondsUntilNext > 0) {
    const m = Math.floor(state.secondsUntilNext / 60);
    const s = state.secondsUntilNext % 60;
    el.textContent = `Next check in ${m}:${String(s).padStart(2, '0')}`;
  } else if (state.status === 'checking') {
    el.textContent = 'Checking now…';
  } else {
    el.textContent = '—';
  }
}

// ─── Core check ─────────────────────────────────────────────
async function doCheck() {
  state.status = 'checking';
  renderStatus();

  try {
    let price, raw;

    if (state.demoMode) {
      const result = demoCheck();
      price = result.price;
      raw = result.raw;
    } else {
      const html = await fetchPage(state.url);
      const result = extractPrice(html, state.selector);
      if (result === null) {
        state.status = 'error';
        state.errorCount++;
        const snippet = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 200);
        log(`Could not extract a price. Page preview: "${snippet}..."`, 'error');
        renderStatus();
        return;
      }
      price = result.price;
      raw = result.raw;
    }

    const below = state.threshold > 0 && price <= state.threshold;

    state.history.push({
      price,
      timestamp: Date.now(),
      belowThreshold: below,
      raw,
    });
    state.lastPrice = price;
    state.errorCount = 0;
    state.status = 'monitoring';

    renderPrice();
    renderHistory();
    renderChart();
    saveState();

    log(`Price: ${formatPrice(price)} ${below ? '— BELOW THRESHOLD!' : ''} [${raw}]`, below ? 'error' : 'success');

    if (below && state.emailEnabled) {
      sendEmailAlert(state.url, price, state.threshold);
    }

  } catch (err) {
    state.status = 'error';
    state.errorCount++;
    const msg = err.message.includes('timed out') || err.message.includes('fetch')
      ? 'Live fetch failed. Enable "Demo Mode" above and click Start to test the dashboard.'
      : `Error: ${err.message}`;
    log(msg, 'error');
    renderStatus();
  }
}

// ─── Demo mode ──────────────────────────────────────────────
let demoBasePrice = 49.99;

function demoCheck() {
  const jitter = (Math.random() - 0.5) * 4;
  demoBasePrice = Math.max(5, demoBasePrice + jitter);
  demoBasePrice = Math.round(demoBasePrice * 100) / 100;
  return { price: demoBasePrice, raw: `Demo $${demoBasePrice.toFixed(2)}` };
}

// ─── Page fetching ──────────────────────────────────────────
const PROXIES = [
  'https://api.allorigins.win/raw?url=',
  'https://corsproxy.io/?url=',
  'https://api.codetabs.com/v1/proxy?quest=',
];

async function fetchPage(url) {
  let lastErr;
  for (let attempt = 0; attempt < PROXIES.length; attempt++) {
    const proxyUrl = PROXIES[attempt] + encodeURIComponent(url);
    try {
      const resp = await fetch(proxyUrl, { signal: AbortSignal.timeout(20000) });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return await resp.text();
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(lastErr.name === 'AbortError'
    ? 'Request timed out'
    : `fetch failed: ${lastErr.message}`);
}

// ─── Price extraction (JS port of scraper.py) ───────────────
function extractPrice(html, selector) {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  if (selector) {
    const el = doc.querySelector(selector);
    if (el) {
      const raw = el.textContent.trim();
      const price = parsePrice(raw);
      if (price !== null) return { price, raw };
    }
    return null;
  }

  let result;

  result = tryJsonLd(doc);
  if (result) return result;

  result = tryMeta(doc);
  if (result) return result;

  result = tryDataAttrs(doc);
  if (result) return result;

  const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
                   .replace(/<style[\s\S]*?<\/style>/gi, ' ')
                   .replace(/<[^>]*>/g, ' ')
                   .replace(/\s+/g, ' ');

  const kw = /(?:price|our\s*price|sale\s*price|now|total)[:\s]*[$€£¥]?\s*([\d,]+\.?\d{0,2})/i;
  let m = text.match(kw);
  if (m) {
    const val = normalizePrice(m[1]);
    if (val !== null && val > 0) return { price: val, raw: m[0].trim() };
  }

  const bare = /[$€£¥]\s*([\d,]+\.?\d{0,2})/;
  m = text.match(bare);
  if (m) {
    const val = normalizePrice(m[1]);
    if (val !== null && val > 0) return { price: val, raw: m[0].trim() };
  }

  const anyPrice = /([\d,]+\.?\d{0,2})/g;
  const matches = [...text.matchAll(anyPrice)].map(mm => normalizePrice(mm[1])).filter(v => v !== null && v > 0);
  if (matches.length) {
    const val = matches[0];
    return { price: val, raw: `$${val.toFixed(2)}` };
  }

  return null;
}

function tryJsonLd(doc) {
  const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    try {
      const data = JSON.parse(script.textContent);
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        const offers = item.offers || (item.mainEntity && item.mainEntity.offers);
        if (offers) {
          const price = offers.price || offers.lowPrice;
          if (price && typeof price === 'number') {
            const raw = offers.url || item.name || `$${price.toFixed(2)}`;
            return { price, raw: String(raw) };
          }
        }
        if (item.price) {
          const p = parseFloat(item.price);
          if (!isNaN(p)) return { price: p, raw: `$${p.toFixed(2)}` };
        }
      }
    } catch { /* skip invalid JSON */ }
  }
  return null;
}

function tryMeta(doc) {
  const selectors = [
    'meta[property="og:price:amount"]',
    'meta[property="product:price:amount"]',
    'meta[name="price"]',
    'meta[itemprop="price"]',
  ];
  for (const sel of selectors) {
    const el = doc.querySelector(sel);
    if (el) {
      const content = el.getAttribute('content');
      if (content) {
        const val = parseFloat(content.replace(/[^0-9.]/g, ''));
        if (!isNaN(val) && val > 0) return { price: val, raw: `$${val.toFixed(2)}` };
      }
    }
  }
  return null;
}

function tryDataAttrs(doc) {
  const priceEl = doc.querySelector('[data-price], [data-automation-id*="price"], [data-testid*="price"], [class*="price"], [class*="Price"]');
  if (priceEl) {
    const raw = priceEl.getAttribute('data-price') || priceEl.textContent.trim();
    const price = parsePrice(raw);
    if (price !== null) return { price, raw };
  }
  return null;
}

function parsePrice(raw) {
  const m = raw.match(/([\d,]+\.?\d{0,2})/);
  return m ? normalizePrice(m[1]) : null;
}

function normalizePrice(value) {
  return parseFloat(value.replace(/,/g, ''));
}

// ─── Renderers ──────────────────────────────────────────────
function renderStatus() {
  const dot = $('#statusDot');
  const text = $('#statusText');
  dot.className = 'status-dot';

  switch (state.status) {
    case 'idle':
      dot.classList.add('idle');
      text.textContent = 'Idle';
      break;
    case 'monitoring':
      dot.classList.add('monitoring');
      text.textContent = 'Monitoring';
      break;
    case 'checking':
      dot.classList.add('checking');
      text.textContent = 'Checking…';
      break;
    case 'error':
      dot.classList.add('error');
      text.textContent = `Error${state.errorCount > 1 ? ` (${state.errorCount})` : ''}`;
      break;
  }
}

function renderPrice() {
  const el = $('#currentPrice');
  if (state.lastPrice === null) {
    el.innerHTML = '<span style="color:var(--text-muted);font-size:1rem;">—</span>';
    return;
  }
  el.innerHTML = `<span class="currency">$</span>${state.lastPrice.toFixed(2)}`;

  const change = $('#priceChange');
  if (state.history.length >= 2) {
    const prev = state.history[state.history.length - 2].price;
    const curr = state.lastPrice;
    const diff = ((curr - prev) / prev * 100).toFixed(2);
    if (curr < prev) {
      change.className = 'price-change down';
      change.textContent = `↓ ${Math.abs(diff)}%`;
    } else if (curr > prev) {
      change.className = 'price-change up';
      change.textContent = `↑ ${diff}%`;
    } else {
      change.className = 'price-change same';
      change.textContent = '→ 0%';
    }
  } else {
    change.className = 'price-change same';
    change.textContent = '—';
  }
}

function renderHistory() {
  const tbody = $('#historyBody');
  if (!state.history.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-center" style="color:var(--text-muted);padding:1rem;">No data yet</td></tr>';
    return;
  }

  tbody.innerHTML = state.history.slice().reverse().map(h => {
    const timeStr = new Date(h.timestamp).toLocaleString();
    const tag = h.belowThreshold ? 'alert' : 'ok';
    const tagText = h.belowThreshold ? 'ALERT' : 'OK';
    return `<tr>
      <td>${timeStr}</td>
      <td><strong>${formatPrice(h.price)}</strong></td>
      <td><span class="tag ${tag}">${tagText}</span></td>
      <td style="font-size:0.7rem;color:var(--text-muted);max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${h.raw}">${h.raw}</td>
    </tr>`;
  }).join('');
}

// ─── Chart ───────────────────────────────────────────────────
let chart = null;

function renderChart() {
  const canvas = $('#priceChart');
  if (!canvas) return;

  if (!state.history.length) {
    document.querySelector('.chart-container').style.display = 'none';
    document.querySelector('.chart-empty').style.display = 'flex';
    return;
  }
  document.querySelector('.chart-container').style.display = 'block';
  document.querySelector('.chart-empty').style.display = 'none';

  const labels = state.history.map(h => {
    return new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  });
  const prices = state.history.map(h => h.price);
  const threshold = state.threshold > 0 ? state.threshold : null;

  const datasets = [{
    label: 'Price',
    data: prices,
    borderColor: '#4f8cff',
    backgroundColor: 'rgba(79, 140, 255, 0.08)',
    fill: true,
    tension: 0.3,
    pointRadius: 3,
    pointBackgroundColor: '#4f8cff',
    pointBorderColor: '#4f8cff',
    pointHoverRadius: 5,
  }];

  if (threshold !== null) {
    datasets.push({
      label: 'Threshold',
      data: Array(labels.length).fill(threshold),
      borderColor: '#f87171',
      borderDash: [6, 4],
      pointRadius: 0,
      fill: false,
      borderWidth: 2,
    });
  }

  if (chart) chart.destroy();

  chart = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        legend: {
          display: threshold !== null,
          labels: { color: '#9aa0b0', font: { size: 11 }, boxWidth: 12, padding: 8 },
        },
        tooltip: {
          backgroundColor: '#1a1d28',
          titleColor: '#e8eaed',
          bodyColor: '#e8eaed',
          borderColor: '#363b4e',
          borderWidth: 1,
          padding: 8,
          callbacks: {
            label: ctx => `${ctx.dataset.label}: $${ctx.parsed.y.toFixed(2)}`,
          },
        },
      },
      scales: {
        x: {
          ticks: { color: '#6b7280', font: { size: 10 }, maxTicksLimit: 10 },
          grid: { color: 'rgba(54,59,78,0.3)' },
        },
        y: {
          ticks: {
            color: '#6b7280',
            font: { size: 10 },
            callback: v => '$' + v.toFixed(2),
          },
          grid: { color: 'rgba(54,59,78,0.3)' },
        },
      },
    },
  });
}

// ─── Log ─────────────────────────────────────────────────────
function log(message, type = 'info') {
  const box = $('#logBox');
  if (!box) return;
  const time = new Date().toLocaleTimeString();
  const div = document.createElement('div');
  div.className = 'log-entry';
  div.innerHTML = `<span class="time">[${time}]</span> <span class="${type}">${message}</span>`;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

// ─── Email Alerts ───────────────────────────────────────────
async function sendEmailAlert(url, price, threshold) {
  const payload = {
    url,
    price,
    threshold,
    smtp: {
      host: state.smtpHost,
      port: state.smtpPort,
      tls: state.smtpTls,
      user: state.smtpUser,
      password: state.smtpPassword,
      from: state.smtpFrom,
      to: state.smtpTo,
    },
  };

  try {
    const resp = await fetch(`${state.serverUrl.replace(/\/+$/, '')}/api/send-alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const data = await resp.json();
    if (resp.ok) {
      log(`Email alert sent: ${data.message}`, 'success');
    } else {
      log(`Email alert failed: ${data.error}`, 'error');
    }
  } catch (err) {
    log(`Email alert error: ${err.message}. Is the server running?`, 'error');
  }
  setEmailStatus('');
}

async function testEmailConfig() {
  const btn = $('#testEmailBtn');
  btn.disabled = true;
  btn.textContent = 'Sending…';
  setEmailStatus('');

  readForm();
  const payload = {
    smtp: {
      host: state.smtpHost,
      port: state.smtpPort,
      tls: state.smtpTls,
      user: state.smtpUser,
      password: state.smtpPassword,
      from: state.smtpFrom,
      to: state.smtpTo,
    },
  };

  try {
    const resp = await fetch(`${state.serverUrl.replace(/\/+$/, '')}/api/test-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const data = await resp.json();
    if (resp.ok) {
      setEmailStatus('Sent!', 'success');
      log('Test email sent successfully.', 'success');
    } else {
      setEmailStatus(data.error, 'error');
      log(`Test email failed: ${data.error}`, 'error');
    }
  } catch (err) {
    setEmailStatus('Connection failed', 'error');
    log(`Test email error: ${err.message}. Is the server running?`, 'error');
  }

  btn.disabled = false;
  btn.textContent = 'Send Test';
}

function setEmailStatus(msg, type) {
  const el = $('#emailStatus');
  if (!el) return;
  if (!msg) { el.textContent = ''; return; }
  el.textContent = msg;
  el.style.color = type === 'success' ? 'var(--green)' : 'var(--red)';
}

// ─── Helpers ────────────────────────────────────────────────
function formatPrice(v) {
  return `$${v.toFixed(2)}`;
}

function clearHistory() {
  if (!state.history.length) return;
  if (!confirm('Clear all price history?')) return;
  state.history = [];
  state.lastPrice = null;
  renderPrice();
  renderHistory();
  renderChart();
  saveState();
  log('History cleared.', 'warn');
}

function exportData() {
  const data = JSON.stringify(state.history, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `pricewatch-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  log('History exported.', 'info');
}

function importData() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.addEventListener('change', () => {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (!Array.isArray(data)) throw new Error('Invalid format');
        state.history = data;
        state.lastPrice = data.length ? data[data.length - 1].price : null;
        renderPrice();
        renderHistory();
        renderChart();
        saveState();
        log(`Imported ${data.length} records.`, 'success');
      } catch (err) {
        log(`Import failed: ${err.message}`, 'error');
      }
    };
    reader.readAsText(file);
  });
  input.click();
}

document.addEventListener('DOMContentLoaded', init);
