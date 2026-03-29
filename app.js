// === CONFIG ===
const SHEET_ID = '13_WlinnLH_iC3bwnHyMhjpi_9wymzZBUTxf3nFyMEIE';
const SHEET_GID = '948015133';
const CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${SHEET_GID}`;
const N8N_WEBHOOK = 'https://nz6.app.n8n.cloud/webhook/aaaa976a-3b61-4587-9624-5b33749cf9a6';
const REFRESH_INTERVAL = 5 * 60 * 1000; // 5 minutes

let allData = [];
let charts = {};

// === CSV PARSER ===
function parseCSV(text) {
  const rows = [];
  let row = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (inQuotes && text[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      row.push(current);
      current = '';
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      row.push(current);
      current = '';
      if (row.some(cell => cell !== '')) {
        rows.push(row);
      }
      row = [];
      if (char === '\r' && text[i + 1] === '\n') i++;
    } else {
      current += char;
    }
  }
  row.push(current);
  if (row.some(cell => cell !== '')) {
    rows.push(row);
  }
  return rows;
}

function csvToObjects(text) {
  const rows = parseCSV(text);
  if (rows.length === 0) return [];
  const headers = rows[0].map(h => h.trim());
  return rows.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = (row[i] || '').trim();
    });
    return obj;
  });
}

// === DATA LOADING ===
async function loadData() {
  const btn = document.getElementById('refresh-btn');
  const icon = document.getElementById('refresh-icon');
  icon.classList.add('spin');
  btn.disabled = true;

  try {
    const response = await fetch(CSV_URL);
    if (!response.ok) throw new Error('Error al cargar datos');
    const text = await response.text();
    allData = csvToObjects(text);
    renderAll();
    document.getElementById('last-update').textContent =
      `Actualizado: ${new Date().toLocaleTimeString('es-ES')}`;
  } catch (err) {
    console.error('Error cargando datos:', err);
    document.getElementById('last-update').textContent = 'Error al cargar datos';
  } finally {
    icon.classList.remove('spin');
    btn.disabled = false;
    document.getElementById('loading').classList.add('hidden');
  }
}

// === RENDER ===
function renderAll() {
  renderKPIs();
  renderCharts();
  renderVacaciones();
  populateFilters();
  renderTable();
}

// === KPIs ===
function renderKPIs() {
  const total = allData.length;
  const resolved = allData.filter(d => isResolved(d['Estado'])).length;
  const failed = allData.filter(d => isFailed(d['Estado'])).length;
  const channels = [...new Set(allData.map(d => d['Canal']))].filter(Boolean);

  document.getElementById('kpi-total').textContent = total;
  document.getElementById('kpi-resolution').textContent = total > 0 ? Math.round((resolved / total) * 100) + '%' : '0%';
  document.getElementById('kpi-failed').textContent = failed;
  document.getElementById('kpi-channels').textContent = channels.length;
}

function isResolved(status) {
  if (!status) return false;
  const s = status.toLowerCase();
  return s.includes('completad') || s.includes('resuelto') || s.includes('exitosa');
}

function isFailed(status) {
  if (!status) return false;
  return status.toLowerCase().includes('fallido');
}

// === CHARTS ===
function renderCharts() {
  renderTypeChart();
  renderChannelChart();
  renderStatusChart();
}

function countBy(arr, key) {
  const counts = {};
  arr.forEach(item => {
    const val = item[key] || 'Sin datos';
    counts[val] = (counts[val] || 0) + 1;
  });
  return counts;
}

const CHART_COLORS = [
  '#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316',
  '#eab308', '#22c55e', '#14b8a6', '#06b6d4', '#3b82f6'
];

function renderTypeChart() {
  const counts = countBy(allData, 'Tipo de Consulta');
  const labels = Object.keys(counts);
  const data = Object.values(counts);

  if (charts.types) charts.types.destroy();
  charts.types = new Chart(document.getElementById('chart-types'), {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{ data, backgroundColor: CHART_COLORS.slice(0, labels.length), borderWidth: 0 }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, padding: 8, font: { size: 11 } } }
      }
    }
  });
}

function renderChannelChart() {
  const counts = countBy(allData, 'Canal');
  const labels = Object.keys(counts);
  const data = Object.values(counts);

  if (charts.channels) charts.channels.destroy();
  charts.channels = new Chart(document.getElementById('chart-channels'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Conversaciones',
        data,
        backgroundColor: '#6366f1',
        borderRadius: 8,
        barPercentage: 0.5
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { stepSize: 1 } },
        x: { grid: { display: false } }
      }
    }
  });
}

function renderStatusChart() {
  const statusMap = {};
  allData.forEach(d => {
    const s = d['Estado'] || 'Sin estado';
    statusMap[s] = (statusMap[s] || 0) + 1;
  });
  const labels = Object.keys(statusMap);
  const data = Object.values(statusMap);

  if (charts.status) charts.status.destroy();
  charts.status = new Chart(document.getElementById('chart-status'), {
    type: 'pie',
    data: {
      labels,
      datasets: [{ data, backgroundColor: CHART_COLORS.slice(0, labels.length), borderWidth: 0 }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, padding: 8, font: { size: 11 } } }
      }
    }
  });
}

// === VACACIONES ===
function renderVacaciones() {
  const vacaciones = allData.filter(d => {
    const subtema = (d['Subtema'] || '').toLowerCase();
    const tipo = (d['Tipo de Consulta'] || '').toLowerCase();
    return subtema.includes('vacacion') || tipo.includes('vacacion');
  });

  const tbody = document.getElementById('vacaciones-body');
  const empty = document.getElementById('vacaciones-empty');

  if (vacaciones.length === 0) {
    tbody.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  tbody.innerHTML = vacaciones.map(d => `
    <tr class="border-b border-gray-50">
      <td class="py-3 px-4 text-gray-900">${d['Nombre Empleado'] || 'N/A'}</td>
      <td class="py-3 px-4 text-gray-600">${d['Fecha'] || ''}</td>
      <td class="py-3 px-4"><span class="badge badge-info">${d['Canal'] || ''}</span></td>
      <td class="py-3 px-4 text-gray-600 max-w-xs truncate">${d['Resumen Consulta'] || ''}</td>
      <td class="py-3 px-4">${statusBadge(d['Estado'])}</td>
    </tr>
  `).join('');
}

function statusBadge(status) {
  if (!status) return '<span class="badge badge-warning">Sin estado</span>';
  if (isResolved(status)) return `<span class="badge badge-success">${status}</span>`;
  if (isFailed(status)) return `<span class="badge badge-danger">${status}</span>`;
  return `<span class="badge badge-warning">${status}</span>`;
}

// === TABLE ===
function populateFilters() {
  populateSelect('filter-canal', 'Canal');
  populateSelect('filter-tipo', 'Tipo de Consulta');
  populateSelect('filter-estado', 'Estado');
}

function populateSelect(id, key) {
  const select = document.getElementById(id);
  const current = select.value;
  const values = [...new Set(allData.map(d => d[key]).filter(Boolean))].sort();
  const firstOption = select.options[0].outerHTML;
  select.innerHTML = firstOption + values.map(v => `<option value="${v}">${v}</option>`).join('');
  select.value = current;
}

function getFilteredData() {
  const search = document.getElementById('filter-search').value.toLowerCase();
  const canal = document.getElementById('filter-canal').value;
  const tipo = document.getElementById('filter-tipo').value;
  const estado = document.getElementById('filter-estado').value;

  return allData.filter(d => {
    if (canal && d['Canal'] !== canal) return false;
    if (tipo && d['Tipo de Consulta'] !== tipo) return false;
    if (estado && d['Estado'] !== estado) return false;
    if (search) {
      const text = Object.values(d).join(' ').toLowerCase();
      if (!text.includes(search)) return false;
    }
    return true;
  });
}

function renderTable() {
  const filtered = getFilteredData();
  const tbody = document.getElementById('table-body');

  tbody.innerHTML = filtered.map(d => `
    <tr class="border-b border-gray-50">
      <td class="py-3 px-3 text-gray-600 whitespace-nowrap">${d['Fecha'] || ''}</td>
      <td class="py-3 px-3 text-gray-900">${d['Nombre Empleado'] || 'N/A'}</td>
      <td class="py-3 px-3"><span class="badge badge-info">${d['Canal'] || ''}</span></td>
      <td class="py-3 px-3 text-gray-700">${d['Tipo de Consulta'] || ''}</td>
      <td class="py-3 px-3 text-gray-600">${d['Subtema'] || ''}</td>
      <td class="py-3 px-3 text-gray-600 max-w-xs truncate">${d['Resumen Consulta'] || ''}</td>
      <td class="py-3 px-3">${statusBadge(d['Estado'])}</td>
    </tr>
  `).join('');
}

// Filter event listeners
['filter-search', 'filter-canal', 'filter-tipo', 'filter-estado'].forEach(id => {
  document.getElementById(id).addEventListener(id === 'filter-search' ? 'input' : 'change', renderTable);
});

// === CHATBOT ===
let chatOpen = false;

function toggleChat() {
  chatOpen = !chatOpen;
  document.getElementById('chat-panel').classList.toggle('hidden', !chatOpen);
  document.getElementById('chat-icon-open').classList.toggle('hidden', chatOpen);
  document.getElementById('chat-icon-close').classList.toggle('hidden', !chatOpen);
  if (chatOpen) {
    document.getElementById('chat-input').focus();
  }
}

async function sendMessage(e) {
  e.preventDefault();
  const input = document.getElementById('chat-input');
  const message = input.value.trim();
  if (!message) return;

  appendMessage(message, 'user');
  input.value = '';
  input.disabled = true;

  // Show typing indicator
  const typingId = showTyping();

  try {
    const response = await fetch(N8N_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, sessionId: getSessionId() })
    });

    removeTyping(typingId);

    if (!response.ok) throw new Error('Error en la respuesta');

    const data = await response.json();
    const reply = typeof data === 'string' ? data :
                  data.output || data.response || data.message || data.text ||
                  (Array.isArray(data) && data[0]?.output) || JSON.stringify(data);
    appendMessage(reply, 'bot');
  } catch (err) {
    removeTyping(typingId);
    appendMessage('Lo siento, hubo un error al procesar tu mensaje. Intenta de nuevo.', 'bot');
    console.error('Chat error:', err);
  } finally {
    input.disabled = false;
    input.focus();
  }
}

function appendMessage(text, sender) {
  const container = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = 'flex gap-2' + (sender === 'user' ? ' justify-end' : '');

  if (sender === 'user') {
    div.innerHTML = `
      <div class="bg-indigo-600 text-white rounded-xl rounded-tr-sm px-4 py-2 text-sm max-w-[80%]">
        ${escapeHtml(text)}
      </div>
    `;
  } else {
    div.innerHTML = `
      <div class="w-7 h-7 bg-indigo-100 rounded-full flex items-center justify-center flex-shrink-0">
        <span class="text-indigo-600 text-xs font-bold">N</span>
      </div>
      <div class="bg-gray-100 rounded-xl rounded-tl-sm px-4 py-2 text-sm text-gray-700 max-w-[80%]">
        ${escapeHtml(text)}
      </div>
    `;
  }

  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function showTyping() {
  const container = document.getElementById('chat-messages');
  const div = document.createElement('div');
  const id = 'typing-' + Date.now();
  div.id = id;
  div.className = 'flex gap-2';
  div.innerHTML = `
    <div class="w-7 h-7 bg-indigo-100 rounded-full flex items-center justify-center flex-shrink-0">
      <span class="text-indigo-600 text-xs font-bold">N</span>
    </div>
    <div class="bg-gray-100 rounded-xl rounded-tl-sm px-4 py-3 flex gap-1">
      <span class="typing-dot"></span>
      <span class="typing-dot"></span>
      <span class="typing-dot"></span>
    </div>
  `;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
  return id;
}

function removeTyping(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function getSessionId() {
  let sid = sessionStorage.getItem('novatech-chat-session');
  if (!sid) {
    sid = 'session-' + Math.random().toString(36).substring(2, 15);
    sessionStorage.setItem('novatech-chat-session', sid);
  }
  return sid;
}

// === INIT ===
loadData();
setInterval(loadData, REFRESH_INTERVAL);
