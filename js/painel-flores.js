/* ============================================================
   painel-flores.js — Aba "Pedido de flores" (por evento)
   - Ambientes (colunas) vêm dos subtítulos do descritivo + extras
   - Cada flor: fornecedor (menu), qtd por ambiente, preço da semana
   - Total por fornecedor e total do pedido
   Guarda em events.pedido_flores (JSON) e usa a tabela flower_suppliers.
   ============================================================ */

let pedidoFlores = { linhas: [], ambientes_extra: [] };
let fornecedoresFlores = [];      // [{id, nome, ordem}]
let _ambientesRender = [];        // nomes das colunas na ordem renderizada
let _pfTimer = null;

function _esc(s) {
  return ('' + (s == null ? '' : s))
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* Primeira letra maiúscula, resto como foi digitado (ex.: "rosa de jardim" → "Rosa de jardim") */
function _capPrimeira(s) {
  s = ('' + (s == null ? '' : s)).trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/* ── CARREGAR ───────────────────────────────────────────────── */
async function carregarPedidoFlores() {
  if (!eventoAtual) return;
  await carregarFornecedoresFlores();
  const pf = eventoAtual.pedido_flores;
  pedidoFlores = (pf && typeof pf === 'object' && !Array.isArray(pf)) ? pf : {};
  if (!Array.isArray(pedidoFlores.linhas)) pedidoFlores.linhas = [];
  if (!Array.isArray(pedidoFlores.ambientes_extra)) pedidoFlores.ambientes_extra = [];
  _verificarAmbientesOrfaos();
  renderPedidoFlores();
}

async function carregarFornecedoresFlores() {
  const { data, error } = await sb.from('flower_suppliers').select('*').order('ordem').order('nome');
  fornecedoresFlores = (!error && data) ? data : [];
}

/* Subtítulos do descritivo = ambientes do evento */
function _ambientesDescritivo() {
  const doc = document.getElementById('descritivo-doc');
  const res = [];
  if (doc) {
    doc.querySelectorAll('.ds-sub-titulo').forEach(el => {
      const t = (el.textContent || '').trim();
      if (t && res.indexOf(t) < 0) res.push(t);
    });
  }
  return res;
}

/* Ambientes ativos = subtítulos do descritivo + extras adicionados na planilha */
function _ambientesAtivos() {
  const res = _ambientesDescritivo();
  (pedidoFlores.ambientes_extra || []).forEach(a => { if (res.indexOf(a) < 0) res.push(a); });
  return res;
}

/* Se um subtítulo saiu do descritivo mas tem flor lançada nele, pergunta
   (não apaga sozinho). OK = manter como extra · Cancelar = remover e zerar. */
function _verificarAmbientesOrfaos() {
  const ativos = _ambientesAtivos();
  const usados = {};
  (pedidoFlores.linhas || []).forEach(l => {
    Object.keys(l.qtds || {}).forEach(a => {
      if ((parseFloat(l.qtds[a]) || 0) > 0) usados[a] = true;
    });
  });
  const orfaos = Object.keys(usados).filter(a => ativos.indexOf(a) < 0);
  let mudou = false;
  orfaos.forEach(a => {
    const manter = confirm(
      'O ambiente "' + a + '" saiu dos subtítulos do descritivo, mas tem flores lançadas na planilha.\n\n' +
      'OK = MANTER como ambiente extra\n' +
      'Cancelar = REMOVER o ambiente e apagar as quantidades dele');
    if (manter) {
      if (pedidoFlores.ambientes_extra.indexOf(a) < 0) pedidoFlores.ambientes_extra.push(a);
    } else {
      (pedidoFlores.linhas || []).forEach(l => { if (l.qtds) delete l.qtds[a]; });
    }
    mudou = true;
  });
  if (mudou) salvarPedidoFlores();
}

/* ── CÁLCULOS ───────────────────────────────────────────────── */
function _qtdTotalFlor(l) {
  let s = 0; const q = l.qtds || {};
  Object.keys(q).forEach(k => s += (parseFloat(q[k]) || 0));
  return s;
}
function _rowTotalFlor(l) { return _qtdTotalFlor(l) * (parseFloat(l.preco) || 0); }
function calcTotalFlores() { return (pedidoFlores.linhas || []).reduce((s, l) => s + _rowTotalFlor(l), 0); }

/* ── RENDER ─────────────────────────────────────────────────── */
function renderPedidoFlores() {
  const cont = document.getElementById('pag-flores-conteudo');
  if (!cont) return;
  const amb = _ambientesAtivos();
  _ambientesRender = amb;
  const doDesc = _ambientesDescritivo();

  let head = '<th class="pf-col-flor">Flor</th><th class="pf-col-forn">Fornecedor</th>';
  amb.forEach((a, i) => {
    const ehExtra = doDesc.indexOf(a) < 0;   // veio do botão "adicionar ambiente"
    head += '<th class="pf-col-amb">' +
      '<span class="pf-amb-link" data-amb-view="' + _esc(a) + '" title="Ver/exportar tudo deste ambiente">' + _esc(a) + '</span>' +
      (ehExtra ? ' <button class="pf-amb-x" title="Remover ambiente extra" onclick="removerAmbienteExtra(' + i + ')">×</button>' : '') +
      '</th>';
  });
  head += '<th class="pf-col-qtd">Qtd</th><th class="pf-col-preco">Preço R$</th><th class="pf-col-total">Total</th><th></th>';

  let body = '';
  (pedidoFlores.linhas || []).forEach((l, idx) => {
    body += '<tr>';
    body += '<td><input class="pf-in" value="' + _esc(l.flor || '') + '" placeholder="Flor" data-idx="' + idx + '" data-k="flor"></td>';
    body += '<td>' + _selectForn(l.fornecedor, idx) + '</td>';
    amb.forEach((a, i) => {
      const v = (l.qtds && l.qtds[a] != null) ? l.qtds[a] : '';
      body += '<td><input class="pf-in pf-qtd" type="number" min="0" value="' + v + '" data-idx="' + idx + '" data-amb="' + i + '"></td>';
    });
    body += '<td class="pf-qtd-total">' + _qtdTotalFlor(l) + '</td>';
    body += '<td><input class="pf-in pf-preco" type="number" min="0" step="0.01" value="' + (l.preco != null && l.preco !== '' ? l.preco : '') + '" placeholder="0,00" data-idx="' + idx + '" data-k="preco"></td>';
    body += '<td class="pf-total-cell">' + fmt(_rowTotalFlor(l)) + '</td>';
    body += '<td><button class="rm-btn" onclick="removerLinhaFlor(' + idx + ')">×</button></td>';
    body += '</tr>';
  });

  cont.innerHTML =
    '<div class="metrics" id="pf-metrics"></div>' +
    '<div class="pf-subtotais" id="pf-subtotais"></div>' +
    '<div class="pf-tabela-wrap"><table class="pf-tabela"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>' +
    '<div class="pf-acoes">' +
      '<button class="add-btn" onclick="addLinhaFlor()">+ Adicionar flor</button>' +
      '<button class="add-btn" onclick="addAmbienteExtra()">+ Adicionar ambiente</button>' +
      '<button class="add-btn" onclick="abrirFornPopup()">⚙ Gerir fornecedores</button>' +
    '</div>';

  renderPfMetrics();
  _bindPfInputs(cont);
}

function renderPfMetrics() {
  const m = document.getElementById('pf-metrics');
  if (m) m.innerHTML = metricHTML('Total do pedido', fmt(calcTotalFlores()), 'bad');
  const s = document.getElementById('pf-subtotais');
  if (s) {
    // inclui todo fornecedor com ao menos uma flor com quantidade (mesmo sem preço),
    // pra ela sempre conseguir abrir e enviar o pedido.
    const porForn = {};
    (pedidoFlores.linhas || []).forEach(l => {
      if (_qtdTotalFlor(l) <= 0) return;
      const f = (l.fornecedor || '').trim() || '(sem fornecedor)';
      porForn[f] = (porForn[f] || 0) + _rowTotalFlor(l);
    });
    const chips = Object.keys(porForn).sort().map(f => {
      const val = porForn[f] > 0 ? ' ' + fmt(porForn[f]) : '';
      return '<span class="pf-chip pf-chip-click" data-forn="' + _esc(f) + '" title="Ver e enviar o pedido deste fornecedor"><strong>' + _esc(f) + ':</strong>' + val + ' 📤</span>';
    }).join('');
    s.innerHTML = chips || '<span class="pf-chip pf-chip-vazio">Lance as flores abaixo (com quantidade) para ver o total e o pedido por fornecedor.</span>';
    s.querySelectorAll('.pf-chip-click').forEach(el => { el.onclick = () => abrirVistaFornecedor(el.dataset.forn); });
  }
}

function _selectForn(valor, idx) {
  valor = valor || '';
  let opts = '<option value="">— fornecedor —</option>';
  let achou = false;
  fornecedoresFlores.forEach(f => {
    if (f.nome === valor) achou = true;
    opts += '<option value="' + _esc(f.nome) + '"' + (f.nome === valor ? ' selected' : '') + '>' + _esc(f.nome) + '</option>';
  });
  if (valor && !achou) opts += '<option value="' + _esc(valor) + '" selected>' + _esc(valor) + ' (fora da lista)</option>';
  return '<select class="pf-in pf-forn" data-idx="' + idx + '" data-k="fornecedor">' + opts + '</select>';
}

/* ── EDIÇÃO (sem re-renderizar a tabela, pra não perder o foco) ── */
function _bindPfInputs(cont) {
  cont.querySelectorAll('.pf-in').forEach(el => {
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', _onPfInput);
    if (el.dataset.k === 'flor') el.addEventListener('blur', _onFlorBlur);
  });
  cont.querySelectorAll('.pf-amb-link').forEach(el => { el.onclick = () => abrirVistaAmbiente(el.dataset.ambView); });
}

/* Ao sair do campo da flor, garante a primeira letra maiúscula */
function _onFlorBlur(e) {
  const el = e.target;
  const idx = parseInt(el.dataset.idx, 10);
  const l = pedidoFlores.linhas[idx];
  if (!l) return;
  const cap = _capPrimeira(el.value);
  if (cap !== el.value) { el.value = cap; l.flor = cap; _salvarPedidoFloresDebounce(); }
}

function _onPfInput(e) {
  const el = e.target;
  const idx = parseInt(el.dataset.idx, 10);
  const l = pedidoFlores.linhas[idx];
  if (!l) return;
  if (el.dataset.amb != null) {
    const amb = _ambientesRender[parseInt(el.dataset.amb, 10)];
    if (!l.qtds) l.qtds = {};
    const v = parseFloat(el.value);
    if (el.value === '' || isNaN(v)) delete l.qtds[amb]; else l.qtds[amb] = v;
    _atualizarLinhaFlor(idx);
  } else if (el.dataset.k === 'preco') {
    l.preco = parseFloat(el.value) || 0;
    _atualizarLinhaFlor(idx);
  } else if (el.dataset.k === 'flor') {
    l.flor = el.value;
  } else if (el.dataset.k === 'fornecedor') {
    l.fornecedor = el.value;
    renderPfMetrics();
  }
  _salvarPedidoFloresDebounce();
}

function _atualizarLinhaFlor(idx) {
  const cont = document.getElementById('pag-flores-conteudo');
  const tr = cont ? cont.querySelectorAll('.pf-tabela tbody tr')[idx] : null;
  if (tr) {
    const l = pedidoFlores.linhas[idx];
    const qEl = tr.querySelector('.pf-qtd-total');
    const tEl = tr.querySelector('.pf-total-cell');
    if (qEl) qEl.textContent = _qtdTotalFlor(l);
    if (tEl) tEl.textContent = fmt(_rowTotalFlor(l));
  }
  renderPfMetrics();
}

/* ── LINHAS / AMBIENTES ─────────────────────────────────────── */
function addLinhaFlor() {
  pedidoFlores.linhas.push({ flor: '', fornecedor: '', qtds: {}, preco: 0 });
  salvarPedidoFlores();
  renderPedidoFlores();
}
function removerLinhaFlor(idx) {
  pedidoFlores.linhas.splice(idx, 1);
  salvarPedidoFlores();
  renderPedidoFlores();
}

/* Importar várias flores de uma vez: cada linha do bloco à esquerda vira uma flor */
function importarFloresLista() {
  const ta = document.getElementById('pf-importar-txt');
  if (!ta) return;
  const nomes = (ta.value || '').split('\n').map(s => s.trim()).filter(Boolean);
  if (!nomes.length) { toast('Escreva ao menos uma flor (uma por linha).', 'erro'); return; }
  nomes.forEach(n => pedidoFlores.linhas.push({ flor: _capPrimeira(n), fornecedor: '', qtds: {}, preco: 0 }));
  ta.value = '';
  salvarPedidoFlores();
  renderPedidoFlores();
  toast(nomes.length === 1 ? '1 flor adicionada ✓' : nomes.length + ' flores adicionadas ✓');
}
function addAmbienteExtra() {
  const nome = _capPrimeira(prompt('Nome do novo ambiente (coluna):') || '');
  if (!nome) return;
  if (_ambientesAtivos().indexOf(nome) >= 0) { toast('Esse ambiente já existe.', 'erro'); return; }
  pedidoFlores.ambientes_extra.push(nome);
  salvarPedidoFlores();
  renderPedidoFlores();
}
function removerAmbienteExtra(i) {
  const amb = _ambientesRender[i];
  if (!amb) return;
  const temQtd = (pedidoFlores.linhas || []).some(l => l.qtds && (parseFloat(l.qtds[amb]) || 0) > 0);
  if (temQtd && !confirm('O ambiente "' + amb + '" tem flores lançadas. Remover mesmo assim (apaga as quantidades dele)?')) return;
  pedidoFlores.ambientes_extra = (pedidoFlores.ambientes_extra || []).filter(a => a !== amb);
  (pedidoFlores.linhas || []).forEach(l => { if (l.qtds) delete l.qtds[amb]; });
  salvarPedidoFlores();
  renderPedidoFlores();
}

/* ── SALVAR ─────────────────────────────────────────────────── */
function _salvarPedidoFloresDebounce() { clearTimeout(_pfTimer); _pfTimer = setTimeout(salvarPedidoFlores, 800); }
async function salvarPedidoFlores() {
  if (!eventoAtual) return;
  eventoAtual.pedido_flores = pedidoFlores;
  const { error } = await sb.from('events').update({ pedido_flores: pedidoFlores }).eq('id', eventoAtual.id);
  if (error) { console.error('salvar pedido flores', error); toast('Erro ao salvar o pedido de flores.', 'erro'); }
}

/* ── FORNECEDORES (cadastro reutilizável) ───────────────────── */
function abrirFornPopup() { renderFornPopup(); const p = document.getElementById('forn-flores-pop'); if (p) p.style.display = 'flex'; }
function fecharFornPopup() { const p = document.getElementById('forn-flores-pop'); if (p) p.style.display = 'none'; renderPedidoFlores(); }

function renderFornPopup() {
  const cont = document.getElementById('forn-flores-lista');
  if (!cont) return;
  cont.innerHTML = fornecedoresFlores.map(f =>
    '<div class="ff-row">' +
      '<input class="pf-in" value="' + _esc(f.nome) + '" onchange="renomearFornFlor(\'' + f.id + '\',this.value)">' +
      '<button class="rm-btn" onclick="removerFornFlor(\'' + f.id + '\')">×</button>' +
    '</div>').join('') || '<div class="pf-chip pf-chip-vazio">Nenhum fornecedor cadastrado ainda.</div>';
}
async function addFornFlor() {
  const inp = document.getElementById('forn-flores-novo');
  const nome = _capPrimeira(inp && inp.value || '');
  if (!nome) return;
  if (fornecedoresFlores.some(f => f.nome.toLowerCase() === nome.toLowerCase())) { toast('Esse fornecedor já está na lista.', 'erro'); return; }
  const { data, error } = await sb.from('flower_suppliers').insert([{ nome, ordem: fornecedoresFlores.length }]).select().single();
  if (error) { toast('Erro ao adicionar fornecedor.', 'erro'); return; }
  fornecedoresFlores.push(data);
  if (inp) inp.value = '';
  renderFornPopup();
}
async function renomearFornFlor(id, nome) {
  nome = _capPrimeira(nome || '');
  if (!nome) return;
  await sb.from('flower_suppliers').update({ nome }).eq('id', id);
  const f = fornecedoresFlores.find(x => x.id === id);
  if (f) f.nome = nome;
}
async function removerFornFlor(id) {
  if (!confirm('Remover este fornecedor da lista? (não apaga o que já foi lançado nos pedidos)')) return;
  await sb.from('flower_suppliers').delete().eq('id', id);
  fornecedoresFlores = fornecedoresFlores.filter(x => x.id !== id);
  renderFornPopup();
}

/* ============================================================
   VISÕES: pedido por fornecedor  e  flores por ambiente
   Abrem um popup com a lista pronta para copiar (WhatsApp),
   salvar como imagem (PNG) ou PDF.
   ============================================================ */
let _pfVistaTexto = '';      // texto em lista, pronto pra colar no WhatsApp
let _pfVistaArq   = 'lista'; // nome base do arquivo ao exportar

function _pfCab() {
  const d = eventoAtual || {};
  const nome = d.nomes || 'Evento';
  const data = d.data_evento ? (typeof fmtData === 'function' ? fmtData(d.data_evento) : d.data_evento) : '';
  return { nome, data };
}

function _pfSlug(s) {
  return ('' + (s == null ? '' : s)).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'lista';
}

function _pfCardCabecalho(rotulo, titulo, cab) {
  return '<div style="border-bottom:2px solid #3d5a47;padding-bottom:14px;margin-bottom:18px">' +
    '<div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#6b8f72;font-weight:600">' + _esc(rotulo) + '</div>' +
    '<div style="font-family:\'Cormorant Garamond\',Georgia,serif;font-size:26px;color:#3d5a47;margin-top:2px">' + _esc(titulo) + '</div>' +
    '<div style="font-size:13px;color:#6b6b6b;margin-top:4px">' + _esc(cab.nome) + (cab.data ? ' · ' + _esc(cab.data) : '') + '</div>' +
  '</div>';
}
function _pfCardRodape() {
  return '<div style="margin-top:22px;padding-top:12px;border-top:1px solid #eee;text-align:center;font-family:\'Cormorant Garamond\',Georgia,serif;font-size:15px;color:#3d5a47">Bruna Ximenes · Decoração Floral</div>';
}
function _pfThEsq(txt, w) {
  return '<th style="text-align:left;padding:6px 0;border-bottom:2px solid #3d5a47;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#6b6b6b' + (w ? ';width:' + w : '') + '">' + _esc(txt) + '</th>';
}
function _pfThDir(txt, w) {
  return '<th style="text-align:right;padding:6px 0;border-bottom:2px solid #3d5a47;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#6b6b6b' + (w ? ';width:' + w : '') + '">' + _esc(txt) + '</th>';
}

function abrirVistaFornecedor(nome) {
  const linhas = (pedidoFlores.linhas || [])
    .filter(l => (((l.fornecedor || '').trim()) || '(sem fornecedor)') === nome && _qtdTotalFlor(l) > 0)
    .map(l => ({ flor: (l.flor || '').trim() || '(sem nome)', qtd: _qtdTotalFlor(l), total: _rowTotalFlor(l) }));
  if (!linhas.length) { toast('Nenhuma flor com quantidade para "' + nome + '".', 'erro'); return; }

  const cab = _pfCab();
  const totalValor = linhas.reduce((s, x) => s + x.total, 0);

  let txt = 'Pedido de flores — ' + nome + '\n' + cab.nome + (cab.data ? ' · ' + cab.data : '') + '\n\n';
  linhas.forEach(x => { txt += '• ' + x.flor + ': ' + x.qtd + '\n'; });
  _pfVistaTexto = txt.trim();
  _pfVistaArq = 'pedido-' + _pfSlug(nome);

  const rows = linhas.map(x =>
    '<tr><td style="padding:9px 0;border-bottom:1px solid #eee">' + _esc(x.flor) + '</td>' +
    '<td style="padding:9px 0;border-bottom:1px solid #eee;text-align:right;font-weight:600">' + x.qtd + '</td></tr>').join('');

  const body = _pfCardCabecalho('Pedido de flores', nome, cab) +
    '<table style="width:100%;border-collapse:collapse;font-size:15px"><thead><tr>' +
      _pfThEsq('Flor') + _pfThDir('Qtd', '70px') +
    '</tr></thead><tbody>' + rows + '</tbody></table>' +
    (totalValor > 0 ? '<div style="margin-top:14px;text-align:right;font-size:12px;color:#999">Valor estimado: ' + fmt(totalValor) + '</div>' : '') +
    _pfCardRodape();
  _mostrarVista(body);
}

function abrirVistaAmbiente(nome) {
  const linhas = (pedidoFlores.linhas || [])
    .filter(l => l.qtds && (parseFloat(l.qtds[nome]) || 0) > 0)
    .map(l => ({ flor: (l.flor || '').trim() || '(sem nome)', forn: (l.fornecedor || '').trim() || '—', qtd: parseFloat(l.qtds[nome]) || 0 }));
  if (!linhas.length) { toast('Nenhuma flor lançada em "' + nome + '".', 'erro'); return; }

  const cab = _pfCab();
  const totalQtd = linhas.reduce((s, x) => s + x.qtd, 0);

  let txt = nome + ' — ' + cab.nome + (cab.data ? ' · ' + cab.data : '') + '\n\n';
  linhas.forEach(x => { txt += '• ' + x.flor + ': ' + x.qtd + (x.forn !== '—' ? ' (' + x.forn + ')' : '') + '\n'; });
  _pfVistaTexto = txt.trim();
  _pfVistaArq = 'ambiente-' + _pfSlug(nome);

  const rows = linhas.map(x =>
    '<tr><td style="padding:9px 0;border-bottom:1px solid #eee">' + _esc(x.flor) + '</td>' +
    '<td style="padding:9px 0;border-bottom:1px solid #eee;color:#888;font-size:13px">' + _esc(x.forn) + '</td>' +
    '<td style="padding:9px 0;border-bottom:1px solid #eee;text-align:right;font-weight:600">' + x.qtd + '</td></tr>').join('');

  const body = _pfCardCabecalho('Flores por ambiente', nome, cab) +
    '<table style="width:100%;border-collapse:collapse;font-size:15px"><thead><tr>' +
      _pfThEsq('Flor') + _pfThEsq('Fornecedor') + _pfThDir('Qtd', '60px') +
    '</tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div style="margin-top:14px;text-align:right;font-size:13px;color:#3d5a47;font-weight:600">Total de unidades: ' + totalQtd + '</div>' +
    _pfCardRodape();
  _mostrarVista(body);
}

function _mostrarVista(bodyHTML) {
  const card = document.getElementById('pf-view-card');
  if (card) card.innerHTML = bodyHTML;
  const pop = document.getElementById('pf-view-pop');
  if (pop) pop.style.display = 'flex';
}
function fecharVistaFlores() {
  const pop = document.getElementById('pf-view-pop');
  if (pop) pop.style.display = 'none';
}

async function copiarVistaTexto() {
  const txt = _pfVistaTexto || '';
  try {
    await navigator.clipboard.writeText(txt);
    toast('Lista copiada ✓ cole no WhatsApp');
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) {}
    document.body.removeChild(ta);
    toast(ok ? 'Lista copiada ✓ cole no WhatsApp' : 'Não consegui copiar automaticamente.', ok ? '' : 'erro');
  }
}

async function _vistaCanvas() {
  const card = document.getElementById('pf-view-card');
  if (!card || typeof html2canvas === 'undefined') return null;
  return await html2canvas(card, { scale: 2, backgroundColor: '#ffffff' });
}

async function exportarVistaImagem() {
  try {
    const c = await _vistaCanvas();
    if (!c) { toast('Não consegui gerar a imagem.', 'erro'); return; }
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = _pfVistaArq + '.png';
    a.click();
    toast('Imagem salva ✓');
  } catch (e) { console.error(e); toast('Erro ao gerar a imagem.', 'erro'); }
}

async function exportarVistaPDF() {
  try {
    const c = await _vistaCanvas();
    if (!c) { toast('Não consegui gerar o PDF.', 'erro'); return; }
    const jsPDFctor = window.jspdf && window.jspdf.jsPDF;
    if (!jsPDFctor) { toast('PDF indisponível.', 'erro'); return; }
    const doc = new jsPDFctor({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const imgData = c.toDataURL('image/png');
    const imgW = pageW;
    const imgH = imgW * (c.height / c.width);
    let posY = 0;
    while (posY < imgH) {
      if (posY > 0) doc.addPage();
      doc.addImage(imgData, 'PNG', 0, -posY, imgW, imgH, undefined, 'FAST');
      posY += pageH;
    }
    doc.save(_pfVistaArq + '.pdf');
    toast('PDF salvo ✓');
  } catch (e) { console.error(e); toast('Erro ao gerar o PDF.', 'erro'); }
}
