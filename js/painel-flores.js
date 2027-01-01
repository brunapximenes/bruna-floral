/* ============================================================
   painel-flores.js — Aba "Pedido de flores" (por evento)
   LAYOUT EM BLOCOS:
   - Um bloco (cartão) por ambiente; ambientes vêm dos subtítulos
     do descritivo + extras. Todos visíveis, sem rolagem lateral.
   - Dentro de cada bloco: flores + quantidade, com fornecedor na flor.
   - Flores sem ambiente ficam no bloco "A distribuir".
   - O fornecedor é uma propriedade da flor (vale em todos os ambientes).
   - Clicar num fornecedor (barra de cima) abre o "hub": lista as
     flores dele e permite adicionar/atribuir em lote + enviar pedido.
   Guarda em events.pedido_flores (JSON) e usa a tabela flower_suppliers.

   Modelo de dados (inalterado na forma, nova semântica nas chaves):
     pedidoFlores.linhas = [{ flor, fornecedor, qtds:{ambiente:valor}, preco }]
     - uma chave em qtds = a flor pertence àquele ambiente (valor pode ser
       número ou '' quando a quantidade ainda não foi definida).
     - qtds vazio {}  = flor "A distribuir" (sem ambiente ainda).
   ============================================================ */

let pedidoFlores = { linhas: [], ambientes_extra: [] };
let fornecedoresFlores = [];      // [{id, nome, ordem}]
let _ambientesRender = [];        // nomes dos ambientes na ordem renderizada
let _pfTimer = null;
const PF_SEM_FORN = '(sem fornecedor)';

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
  if (!Array.isArray(pedidoFlores.ambientes_ordem)) pedidoFlores.ambientes_ordem = [];
  if (!Array.isArray(pedidoFlores.ambientes_recolhidos)) pedidoFlores.ambientes_recolhidos = [];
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

/* Ambientes ativos = subtítulos do descritivo + extras adicionados na planilha.
   A ordem segue "ambientes_ordem" (definida ao arrastar); ambientes novos
   (subtítulos recém-criados) entram no fim até serem reposicionados. */
function _ambientesAtivos() {
  const res = _ambientesDescritivo();
  (pedidoFlores.ambientes_extra || []).forEach(a => { if (res.indexOf(a) < 0) res.push(a); });
  const ordem = pedidoFlores.ambientes_ordem || [];
  res.sort((a, b) => {
    let ia = ordem.indexOf(a), ib = ordem.indexOf(b);
    if (ia < 0) ia = Infinity;
    if (ib < 0) ib = Infinity;
    return ia - ib;
  });
  return res;
}

/* Se um subtítulo saiu do descritivo mas tem flor lançada nele, pergunta
   (não apaga sozinho). OK = manter como extra · Cancelar = remover e zerar. */
function _verificarAmbientesOrfaos() {
  const ativos = _ambientesAtivos();
  const usados = {};
  (pedidoFlores.linhas || []).forEach(l => {
    Object.keys(l.qtds || {}).forEach(a => { usados[a] = true; });
  });
  const orfaos = Object.keys(usados).filter(a => ativos.indexOf(a) < 0);
  let mudou = false;
  orfaos.forEach(a => {
    const manter = confirm(
      'O ambiente "' + a + '" saiu dos subtítulos do descritivo, mas tem flores lançadas na planilha.\n\n' +
      'OK = MANTER como ambiente extra\n' +
      'Cancelar = REMOVER o ambiente e apagar as flores dele');
    if (manter) {
      if (pedidoFlores.ambientes_extra.indexOf(a) < 0) pedidoFlores.ambientes_extra.push(a);
    } else {
      (pedidoFlores.linhas || []).forEach(l => { if (l.qtds) delete l.qtds[a]; });
      // flor que ficou sem nenhum ambiente vira "A distribuir" (não some)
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

function _grupoForn(l) { return ((l.fornecedor || '').trim()) || PF_SEM_FORN; }

/* Flores (com índice real) de um ambiente, na ordem da lista */
function _floresDoAmbiente(amb) {
  const res = [];
  (pedidoFlores.linhas || []).forEach((l, i) => { if (l.qtds && (amb in l.qtds)) res.push({ l, i }); });
  return res;
}
/* Flores sem nenhum ambiente ("A distribuir") */
function _floresSemAmbiente() {
  const res = [];
  (pedidoFlores.linhas || []).forEach((l, i) => { if (!l.qtds || Object.keys(l.qtds).length === 0) res.push({ l, i }); });
  return res;
}
function _qtdAmbiente(amb) {
  let s = 0;
  (pedidoFlores.linhas || []).forEach(l => { if (l.qtds && (amb in l.qtds)) s += parseFloat(l.qtds[amb]) || 0; });
  return s;
}

/* ── RENDER PRINCIPAL ───────────────────────────────────────── */
function renderPedidoFlores() {
  const cont = document.getElementById('pag-flores-conteudo');
  if (!cont) return;
  const amb = _ambientesAtivos();
  _ambientesRender = amb;
  const doDesc = _ambientesDescritivo();

  let blocos = '';
  amb.forEach(a => {
    const ehExtra = doDesc.indexOf(a) < 0;
    blocos += _blocoAmbienteHTML(a, ehExtra);
  });
  if (!blocos) {
    blocos = '<div class="pf-vazio">Este evento ainda não tem ambientes. Os ambientes vêm dos <strong>subtítulos do descritivo</strong> — crie um subtítulo lá, ou use "➕ Adicionar ambiente" abaixo.</div>';
  }

  cont.innerHTML =
    '<div class="metrics" id="pf-metrics"></div>' +
    '<div class="pf-fornbar" id="pf-fornbar"></div>' +
    '<div class="pf-todas" id="pf-todas"></div>' +
    '<div class="pf-blocos" id="pf-blocos">' + blocos + '</div>' +
    '<div class="pf-acoes">' +
      '<button class="add-btn" onclick="addAmbienteExtra()">➕ Adicionar ambiente</button>' +
      '<button class="add-btn" onclick="abrirFornPopup()">⚙ Gerir fornecedores</button>' +
    '</div>';

  renderPfMetrics();
  renderFornbar();
  renderTodasFlores();
  _bindBlocos(cont);
}

/* Nomes distintos de todas as flores em uso (na ordem da lista) */
function _floresDistintas() {
  const seen = [];
  (pedidoFlores.linhas || []).forEach(l => {
    const n = (l.flor || '').trim();
    if (n && seen.indexOf(n) < 0) seen.push(n);
  });
  return seen;
}

/* Painel "Todas as flores do pedido": lista vertical. Cada flor é uma linha com
   total de maços (somatório dos ambientes) e preço (vale em todos os ambientes).
   No fim há um campo aberto: digita e tecla ENTER para ir somando flores (sem
   botão). Flor nova nasce "A distribuir" até você colocá-la num ambiente. */
let _pfFocarAdd = false;
let _pfSelModo = false;          // modo "selecionar flores"
let _pfSel = new Set();          // nomes de flores marcadas

function renderTodasFlores() {
  const box = document.getElementById('pf-todas');
  if (!box) return;
  const itens = (pedidoFlores.linhas || []).map((l, i) => ({ l, i })).filter(o => (o.l.flor || '').trim());
  const nomes = itens.map(o => (o.l.flor || '').trim());

  const rows = itens.map(o => {
    const l = o.l, idx = o.i;
    const nome = (l.flor || '').trim();
    const q = _qtdTotalFlor(l);
    const preco = (l.preco != null && l.preco !== '' && l.preco !== 0) ? l.preco : '';
    const tot = _rowTotalFlor(l);
    return '<div class="pf-todas-row" data-idx="' + idx + '">' +
      (_pfSelModo ? '<input type="checkbox" class="pf-todas-chk" data-nome="' + _esc(nome) + '"' + (_pfSel.has(nome) ? ' checked' : '') + '>' : '') +
      '<input class="pf-in pf-todas-nome" value="' + _esc(l.flor || '') + '" data-idx="' + idx + '">' +
      '<select class="pf-in pf-todas-forn" data-idx="' + idx + '">' + _fornOpcoes(l.fornecedor) + '</select>' +
      '<button class="pf-todas-locais" title="Ver em quais ambientes esta flor está e as quantidades" data-idx="' + idx + '">📍</button>' +
      '<span class="pf-todas-q" data-idx="' + idx + '">' + (q || '—') + '</span>' +
      '<input class="pf-in pf-todas-preco" type="number" min="0" step="0.01" value="' + preco + '" placeholder="0,00" data-idx="' + idx + '">' +
      '<span class="pf-todas-total" data-idx="' + idx + '">' + (tot > 0 ? fmt(tot) : '—') + '</span>' +
      '<button class="rm-btn pf-todas-del" title="Remover esta flor do pedido" data-idx="' + idx + '">×</button>' +
    '</div>';
  }).join('');

  const addRow =
    '<div class="pf-todas-row pf-todas-addrow">' +
      '<input class="pf-in pf-todas-add" placeholder="+ nova flor — tecle Enter para adicionar e seguir digitando">' +
      '<span></span><span></span><span></span><span></span>' +
    '</div>';

  box.innerHTML =
    '<div class="pf-todas-head">' +
      '<span class="pf-todas-tit">🌸 Todas as flores do pedido (' + itens.length + ')</span>' +
      (nomes.length ? '<span class="pf-todas-btns">' +
        '<button class="add-btn pf-todas-ordenar" title="Organizar as flores em ordem alfabética">🔤 A–Z</button>' +
        '<button class="add-btn pf-todas-ordenar-forn" title="Agrupar as flores por fornecedor">🏷 Por fornecedor</button>' +
        '<button class="add-btn pf-todas-copiar">' + (_pfSelModo ? '📋 Copiar selecionadas (' + _pfSel.size + ')' : '📋 Copiar nomes') + '</button>' +
        '<button class="add-btn pf-todas-selecionar">' + (_pfSelModo ? '✕ Sair da seleção' : '☑ Selecionar') + '</button>' +
      '</span>' : '') +
    '</div>' +
    '<div class="pf-todas-row pf-todas-cabec">' + (_pfSelModo ? '<span></span>' : '') + '<span>Flor</span><span>Fornecedor</span><span></span><span class="pf-todas-q">Maços</span><span>Preço R$</span><span>Total</span><span></span></div>' +
    '<div class="pf-todas-lista">' + rows + addRow + '</div>' +
    '<div class="pf-todas-dica">Digite uma flor e tecle <strong>Enter</strong> para adicionar a próxima embaixo. O <strong>📍</strong> ao lado mostra em quais ambientes a flor está e as quantidades. <strong>Maços</strong> = soma das quantidades; o <strong>preço</strong> vale pra flor em todos os ambientes.</div>';

  box.querySelectorAll('.pf-todas-nome').forEach(el => {
    el.addEventListener('blur', _onTodasNomeBlur);
    el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const a = box.querySelector('.pf-todas-add'); if (a) a.focus(); } });
  });
  box.querySelectorAll('.pf-todas-forn').forEach(el => el.addEventListener('change', _onTodasForn));
  box.querySelectorAll('.pf-todas-locais').forEach(el => { el.onclick = () => abrirFlorAmbientes(+el.dataset.idx); });
  box.querySelectorAll('.pf-todas-preco').forEach(el => el.addEventListener('input', _onTodasPreco));
  box.querySelectorAll('.pf-todas-del').forEach(el => { el.onclick = () => _todasRemover(+el.dataset.idx); });
  const add = box.querySelector('.pf-todas-add');
  if (add) {
    add.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); _todasAdicionar(add.value); }
    });
  }
  box.classList.toggle('selmode', _pfSelModo);
  box.querySelectorAll('.pf-todas-chk').forEach(el => {
    el.onchange = () => {
      const n = el.dataset.nome;
      if (el.checked) _pfSel.add(n); else _pfSel.delete(n);
      const cp2 = box.querySelector('.pf-todas-copiar');
      if (cp2) cp2.textContent = '📋 Copiar selecionadas (' + _pfSel.size + ')';
    };
  });
  const selBtn = box.querySelector('.pf-todas-selecionar');
  if (selBtn) selBtn.onclick = () => { _pfSelModo = !_pfSelModo; if (!_pfSelModo) _pfSel.clear(); renderTodasFlores(); };

  const cp = box.querySelector('.pf-todas-copiar');
  if (cp) cp.onclick = () => {
    if (_pfSelModo) {
      const sels = nomes.filter(n => _pfSel.has(n));
      if (!sels.length) { toast('Marque ao menos uma flor para copiar.', 'erro'); return; }
      _copiarTexto(sels.join('\n'), sels.length + (sels.length === 1 ? ' flor copiada ✓' : ' flores copiadas ✓'));
    } else {
      _copiarTexto(nomes.join('\n'), nomes.length + ' flores copiadas ✓');
    }
  };
  const ord = box.querySelector('.pf-todas-ordenar');
  if (ord) ord.onclick = ordenarFloresAZ;
  const ordF = box.querySelector('.pf-todas-ordenar-forn');
  if (ordF) ordF.onclick = ordenarFloresPorFornecedor;

  if (_pfFocarAdd && add) { add.focus(); _pfFocarAdd = false; }
}

/* Reorganiza a lista principal em ordem alfabética (ignora acento/maiúscula) */
function ordenarFloresAZ() {
  pedidoFlores.linhas.sort((a, b) =>
    (a.flor || '').localeCompare((b.flor || ''), 'pt', { sensitivity: 'base', numeric: true }));
  salvarPedidoFlores();
  renderPedidoFlores();
  toast('Flores organizadas de A a Z ✓');
}

/* Agrupa por fornecedor (sem fornecedor por último); dentro de cada um, A→Z */
function ordenarFloresPorFornecedor() {
  pedidoFlores.linhas.sort((a, b) => {
    const fa = (a.fornecedor || '').trim();
    const fb = (b.fornecedor || '').trim();
    if (!fa && fb) return 1;            // sem fornecedor vai pro fim
    if (fa && !fb) return -1;
    const porForn = fa.localeCompare(fb, 'pt', { sensitivity: 'base' });
    if (porForn !== 0) return porForn;
    return (a.flor || '').localeCompare((b.flor || ''), 'pt', { sensitivity: 'base', numeric: true });
  });
  salvarPedidoFlores();
  renderPedidoFlores();
  toast('Flores agrupadas por fornecedor ✓');
}

function _todasAdicionar(nome) {
  nome = _capPrimeira(nome);
  if (!nome) return;
  if (_acharFlorPorNome(nome)) { toast('"' + nome + '" já está na lista.', 'erro'); return; }
  pedidoFlores.linhas.push({ flor: nome, fornecedor: '', qtds: {}, preco: 0 });
  salvarPedidoFlores();
  _pfFocarAdd = true;       // volta o cursor pro campo de adicionar
  renderPedidoFlores();
}

function _todasRemover(idx) {
  const l = pedidoFlores.linhas[idx];
  if (!l) return;
  if (_qtdTotalFlor(l) > 0 && !confirm('Remover "' + (l.flor || 'esta flor') + '" do pedido? Ela tem quantidades lançadas em ambiente(s).')) return;
  pedidoFlores.linhas.splice(idx, 1);
  salvarPedidoFlores();
  renderPedidoFlores();
}

function _onTodasNomeBlur(e) {
  const idx = +e.target.dataset.idx;
  const l = pedidoFlores.linhas[idx];
  if (!l) return;
  const cap = _capPrimeira(e.target.value);
  // nome apagado numa flor sem ambiente → remove a flor (evita "fantasma")
  if (!cap && (!l.qtds || Object.keys(l.qtds).length === 0)) {
    pedidoFlores.linhas.splice(idx, 1);
    salvarPedidoFlores();
    renderPedidoFlores();
    return;
  }
  l.flor = cap;
  e.target.value = cap;
  // a mesma flor pode aparecer nos blocos de ambiente → sincroniza
  const cont = document.getElementById('pag-flores-conteudo');
  if (cont) cont.querySelectorAll('.pf-fl-nome[data-idx="' + idx + '"]').forEach(inp => { inp.value = cap; });
  _salvarPedidoFloresDebounce();
}

function _onTodasPreco(e) {
  const l = pedidoFlores.linhas[+e.target.dataset.idx];
  if (!l) return;
  l.preco = parseFloat(e.target.value) || 0;
  _pfLiveTotais();
  _salvarPedidoFloresDebounce();
}

function _onTodasForn(e) {
  const idx = +e.target.dataset.idx;
  const l = pedidoFlores.linhas[idx];
  if (!l) return;
  l.fornecedor = e.target.value;
  // sincroniza o fornecedor nos blocos de ambiente (mesma flor) + atualiza as etiquetas
  const cont = document.getElementById('pag-flores-conteudo');
  if (cont) cont.querySelectorAll('.pf-fl-forn[data-idx="' + idx + '"]').forEach(s => { s.value = e.target.value; });
  renderFornbar();
  salvarPedidoFlores();
}

/* ── POPUP "LOCAIS DA FLOR": ambientes onde a flor está + quantidades ─ */
let _faLinha = null;   // a flor (objeto) sendo vista no popup

function abrirFlorAmbientes(idx) {
  _faLinha = pedidoFlores.linhas[idx] || null;
  if (!_faLinha) return;
  pfFaRender();
  const p = document.getElementById('pf-flor-amb-pop');
  if (p) p.style.display = 'flex';
}
function pfFaFechar() {
  const p = document.getElementById('pf-flor-amb-pop');
  if (p) p.style.display = 'none';
  _faLinha = null;
  renderPedidoFlores();   // reflete nos blocos e na lista o que foi editado aqui
}

function pfFaRender() {
  if (!_faLinha) return;
  const l = _faLinha;
  const tit = document.getElementById('pf-fa-tit');
  const sub = document.getElementById('pf-fa-sub');
  const lista = document.getElementById('pf-fa-lista');
  const selAdd = document.getElementById('pf-fa-amb');
  if (tit) tit.textContent = l.flor || '(sem nome)';

  const ambs = Object.keys(l.qtds || {});
  if (sub) sub.textContent = 'Total: ' + _qtdTotalFlor(l) + ' maço(s) em ' + ambs.length + ' ambiente(s)';

  if (lista) {
    lista.innerHTML = ambs.length ? ambs.map(a => {
      const v = (l.qtds[a] != null && l.qtds[a] !== '') ? l.qtds[a] : '';
      return '<div class="pf-fa-row">' +
        '<span class="pf-fa-amb-nome">' + _esc(a) + '</span>' +
        '<input class="pf-in pf-fa-q" type="number" min="0" value="' + v + '" placeholder="qtd" data-amb="' + _esc(a) + '">' +
        '<button class="rm-btn pf-fa-del" title="Tirar esta flor deste ambiente" data-amb="' + _esc(a) + '">×</button>' +
      '</div>';
    }).join('') : '<div class="pf-fa-vazio">Esta flor ainda não está em nenhum ambiente. Use "Adicionar em" abaixo para colocá-la num.</div>';
  }

  // select: ambientes onde a flor AINDA não está
  if (selAdd) {
    const naoUsados = _ambientesAtivos().filter(a => !(a in (l.qtds || {})));
    selAdd.innerHTML = '<option value="">adicionar em um ambiente…</option>' +
      naoUsados.map(a => '<option value="' + _esc(a) + '">' + _esc(a) + '</option>').join('');
  }

  // ligações
  if (lista) {
    lista.querySelectorAll('.pf-fa-q').forEach(el => el.addEventListener('input', _onFaQtd));
    lista.querySelectorAll('.pf-fa-del').forEach(el => { el.onclick = () => _faRemoverAmbiente(el.dataset.amb); });
  }
  if (selAdd) selAdd.onchange = () => { if (selAdd.value) _faAddAmbiente(selAdd.value); };
}

function _onFaQtd(e) {
  if (!_faLinha) return;
  if (!_faLinha.qtds) _faLinha.qtds = {};
  const amb = e.target.dataset.amb;
  const v = e.target.value;
  if (v === '') _faLinha.qtds[amb] = '';
  else { const n = parseFloat(v); _faLinha.qtds[amb] = isNaN(n) ? '' : n; }
  const sub = document.getElementById('pf-fa-sub');
  if (sub) sub.textContent = 'Total: ' + _qtdTotalFlor(_faLinha) + ' maço(s) em ' + Object.keys(_faLinha.qtds).length + ' ambiente(s)';
  _salvarPedidoFloresDebounce();
}
function _faRemoverAmbiente(amb) {
  if (!_faLinha || !_faLinha.qtds) return;
  delete _faLinha.qtds[amb];
  salvarPedidoFlores();
  pfFaRender();
}
function _faAddAmbiente(amb) {
  if (!_faLinha) return;
  if (!_faLinha.qtds) _faLinha.qtds = {};
  if (!(amb in _faLinha.qtds)) _faLinha.qtds[amb] = '';
  salvarPedidoFlores();
  pfFaRender();
}

/* Opções do <select> de fornecedor, com o valor atual selecionado */
function _fornOpcoes(valor) {
  valor = valor || '';
  let opts = '<option value="">— fornecedor —</option>';
  let achou = false;
  fornecedoresFlores.forEach(f => {
    if (f.nome === valor) achou = true;
    opts += '<option value="' + _esc(f.nome) + '"' + (f.nome === valor ? ' selected' : '') + '>' + _esc(f.nome) + '</option>';
  });
  if (valor && !achou) opts += '<option value="' + _esc(valor) + '" selected>' + _esc(valor) + ' (fora da lista)</option>';
  return opts;
}

function _florRowHTML(o, amb) {
  const l = o.l, idx = o.i;
  const q = (l.qtds && l.qtds[amb] != null && l.qtds[amb] !== '') ? l.qtds[amb] : '';
  return '<div class="pf-fl-row">' +
      '<input class="pf-in pf-fl-nome" value="' + _esc(l.flor || '') + '" placeholder="Flor" data-idx="' + idx + '">' +
      '<input class="pf-in pf-fl-qtd" type="number" min="0" value="' + q + '" placeholder="qtd" data-idx="' + idx + '" data-amb="' + _esc(amb) + '">' +
      '<button class="rm-btn pf-fl-del" title="Tirar esta flor deste ambiente" data-idx="' + idx + '" data-amb="' + _esc(amb) + '">×</button>' +
      '<select class="pf-in pf-fl-forn" data-idx="' + idx + '">' + _fornOpcoes(l.fornecedor) + '</select>' +
    '</div>';
}

function _blocoAmbienteHTML(amb, ehExtra) {
  const flores = _floresDoAmbiente(amb);
  const linhas = flores.map(o => _florRowHTML(o, amb)).join('') ||
    '<div class="pf-bloco-vazio">Nenhuma flor ainda. Adicione abaixo.</div>';
  const recolhido = (pedidoFlores.ambientes_recolhidos || []).indexOf(amb) >= 0;
  return '<div class="pf-bloco' + (recolhido ? ' pf-bloco-recolhido' : '') + '" data-amb="' + _esc(amb) + '">' +
    '<div class="pf-bloco-head" data-amb="' + _esc(amb) + '" title="Arraste para reposicionar o ambiente">' +
      '<button class="pf-bloco-toggle" data-amb="' + _esc(amb) + '" title="Recolher / abrir este ambiente">' + (recolhido ? '▸' : '▾') + '</button>' +
      '<span class="pf-bloco-grip" aria-hidden="true">⠿</span>' +
      '<span class="pf-bloco-tit">' + _esc(amb) + '</span>' +
      '<span class="pf-bloco-acoes">' +
        '<button class="pf-amb-view" title="Ver / enviar a lista deste ambiente" data-amb="' + _esc(amb) + '">📤</button>' +
        (ehExtra ? '<button class="pf-amb-del" title="Remover este ambiente extra" data-amb="' + _esc(amb) + '">🗑</button>' : '') +
      '</span>' +
    '</div>' +
    '<div class="pf-bloco-corpo"' + (recolhido ? ' style="display:none"' : '') + '>' +
      '<div class="pf-bloco-flores">' + linhas + '</div>' +
      '<div class="pf-bloco-add">' +
        '<div class="pf-add-linha">' +
          '<input class="pf-in pf-add-nome" placeholder="+ nova flor" data-amb="' + _esc(amb) + '">' +
          '<button class="pf-add-btn" data-amb="' + _esc(amb) + '">+</button>' +
        '</div>' +
        '<span class="pf-colar-tgl" data-amb="' + _esc(amb) + '">📋 colar várias flores</span>' +
        '<div class="pf-colar-box" style="display:none">' +
          '<textarea class="pf-colar-txt" placeholder="Uma flor por linha"></textarea>' +
          '<button class="pf-colar-btn" data-amb="' + _esc(amb) + '">Adicionar todas a este ambiente</button>' +
        '</div>' +
      '</div>' +
      '<div class="pf-bloco-rodape">Maços: ' + _qtdAmbiente(amb) + '</div>' +
    '</div>' +
  '</div>';
}

function _blocoDistribuirHTML() {
  const flores = _floresSemAmbiente();
  const ambs = _ambientesAtivos();
  const optsAmb = '<option value="">mover para…</option>' +
    ambs.map(a => '<option value="' + _esc(a) + '">' + _esc(a) + '</option>').join('');
  const linhas = flores.map(o => {
    const l = o.l, idx = o.i;
    return '<div class="pf-dist-row">' +
        '<input class="pf-in pf-fl-nome" value="' + _esc(l.flor || '') + '" placeholder="Flor" data-idx="' + idx + '">' +
        '<button class="rm-btn pf-dist-del" title="Remover esta flor do pedido" data-idx="' + idx + '">×</button>' +
        '<div class="pf-dist-ctrls">' +
          '<select class="pf-in pf-fl-forn" data-idx="' + idx + '">' + _fornOpcoes(l.fornecedor) + '</select>' +
          '<select class="pf-in pf-dist-mover" data-idx="' + idx + '">' + optsAmb + '</select>' +
        '</div>' +
      '</div>';
  }).join('');
  return '<div class="pf-bloco pf-bloco-distribuir">' +
    '<div class="pf-bloco-head"><span class="pf-bloco-tit">A distribuir</span></div>' +
    '<div class="pf-bloco-dica">Flores sem ambiente. Escolha o fornecedor e use "mover para…" para colocá-las num ambiente.</div>' +
    '<div class="pf-bloco-flores">' + linhas + '</div>' +
  '</div>';
}

function renderPfMetrics() {
  const m = document.getElementById('pf-metrics');
  if (m) m.innerHTML = metricHTML('Total do pedido', fmt(calcTotalFlores()), 'bad');
}

/* Barra de fornecedores em uso (mesmo com valor zero) + abrir fornecedor */
function renderFornbar() {
  const bar = document.getElementById('pf-fornbar');
  if (!bar) return;
  const grupos = {};  // nome -> {qtdFlores, valor}
  (pedidoFlores.linhas || []).forEach(l => {
    const g = _grupoForn(l);
    if (!grupos[g]) grupos[g] = { n: 0, valor: 0 };
    grupos[g].n += 1;
    grupos[g].valor += _rowTotalFlor(l);
  });
  const nomes = Object.keys(grupos).sort((a, b) => {
    if (a === PF_SEM_FORN) return 1;       // "(sem fornecedor)" por último
    if (b === PF_SEM_FORN) return -1;
    return a.localeCompare(b);
  });

  let chips = nomes.map(g => {
    const info = grupos[g];
    const val = info.valor > 0 ? ' · ' + fmt(info.valor) : '';
    const cls = g === PF_SEM_FORN ? ' pf-chip-semforn' : '';
    return '<span class="pf-chip pf-chip-click' + cls + '" data-forn="' + _esc(g) + '" title="Abrir e montar o pedido deste fornecedor">' +
      '<strong>' + _esc(g) + '</strong> <span class="pf-chip-n">(' + info.n + ')</span>' + val + '</span>';
  }).join('');

  // select para abrir um fornecedor mesmo sem flores ainda
  let sel = '<select class="pf-in pf-abrir-forn"><option value="">➕ abrir fornecedor…</option>' +
    fornecedoresFlores.map(f => '<option value="' + _esc(f.nome) + '">' + _esc(f.nome) + '</option>').join('') +
    '</select>';

  bar.innerHTML =
    '<span class="pf-fornbar-lbl">Fornecedores:</span>' +
    (chips || '<span class="pf-chip pf-chip-vazio">nenhum ainda</span>') +
    sel +
    '<button class="add-btn pf-fornbar-gerir" title="Cadastrar, renomear ou remover fornecedores">⚙ Cadastrar fornecedores</button>';

  bar.querySelectorAll('.pf-chip-click').forEach(el => { el.onclick = () => abrirFornHub(el.dataset.forn); });
  const abrir = bar.querySelector('.pf-abrir-forn');
  if (abrir) abrir.onchange = () => { const v = abrir.value; abrir.value = ''; if (v) abrirFornHub(v); };
  const gerir = bar.querySelector('.pf-fornbar-gerir');
  if (gerir) gerir.onclick = abrirFornPopup;
}

/* ── BINDINGS DOS BLOCOS (sem re-render a cada tecla) ───────── */
function _bindBlocos(cont) {
  cont.querySelectorAll('.pf-fl-nome').forEach(el => {
    el.addEventListener('input', _onFlorNome);
    el.addEventListener('blur', _onFlorNomeBlur);
  });
  cont.querySelectorAll('.pf-fl-qtd').forEach(el => el.addEventListener('input', _onFlorQtd));
  cont.querySelectorAll('.pf-fl-forn').forEach(el => el.addEventListener('change', _onFlorForn));
  cont.querySelectorAll('.pf-fl-del').forEach(el => { el.onclick = () => removerFlorAmbiente(+el.dataset.idx, el.dataset.amb); });
  cont.querySelectorAll('.pf-add-btn').forEach(el => {
    el.onclick = () => {
      const inp = el.parentElement.querySelector('.pf-add-nome');
      addFlorAmbiente(el.dataset.amb, inp ? inp.value : '');
    };
  });
  cont.querySelectorAll('.pf-add-nome').forEach(el => {
    el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addFlorAmbiente(el.dataset.amb, el.value); } });
  });
  cont.querySelectorAll('.pf-colar-tgl').forEach(el => {
    el.onclick = () => { const box = el.parentElement.querySelector('.pf-colar-box'); if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none'; };
  });
  cont.querySelectorAll('.pf-colar-btn').forEach(el => {
    el.onclick = () => { const ta = el.parentElement.querySelector('.pf-colar-txt'); colarFloresAmbiente(el.dataset.amb, ta ? ta.value : ''); };
  });
  cont.querySelectorAll('.pf-amb-view').forEach(el => { el.onclick = () => abrirVistaAmbiente(el.dataset.amb); });
  cont.querySelectorAll('.pf-amb-del').forEach(el => { el.onclick = () => removerAmbienteExtra(el.dataset.amb); });
  cont.querySelectorAll('.pf-dist-del').forEach(el => { el.onclick = () => removerFlorLinha(+el.dataset.idx); });
  cont.querySelectorAll('.pf-dist-mover').forEach(el => {
    el.onchange = () => { if (el.value) moverFlorParaAmbiente(+el.dataset.idx, el.value); };
  });
  // recolher / abrir cada ambiente individualmente
  cont.querySelectorAll('.pf-bloco-toggle').forEach(el => { el.onclick = e => { e.stopPropagation(); _toggleRecolherAmbiente(el.dataset.amb); }; });
  // arrastar os cabeçalhos dos blocos para reposicionar os ambientes
  cont.querySelectorAll('.pf-bloco-head[data-amb]').forEach(h => _pfArmarArraste(h));
}

/* Recolhe/abre um ambiente (só o nome fica visível quando recolhido) */
function _toggleRecolherAmbiente(amb) {
  if (!amb) return;
  const lista = pedidoFlores.ambientes_recolhidos || (pedidoFlores.ambientes_recolhidos = []);
  const i = lista.indexOf(amb);
  const recolher = (i < 0);
  if (recolher) lista.push(amb); else lista.splice(i, 1);
  const bloco = document.querySelector('.pf-bloco[data-amb="' + (window.CSS && CSS.escape ? CSS.escape(amb) : amb) + '"]');
  if (bloco) {
    bloco.classList.toggle('pf-bloco-recolhido', recolher);
    const corpo = bloco.querySelector('.pf-bloco-corpo');
    if (corpo) corpo.style.display = recolher ? 'none' : '';
    const t = bloco.querySelector('.pf-bloco-toggle');
    if (t) t.textContent = recolher ? '▸' : '▾';
  }
  _salvarPedidoFloresDebounce();
}

/* ── ARRASTAR AMBIENTES (mouse + toque) ─────────────────────────
   Arraste livre (vertical e horizontal, pode mudar de coluna). Usa
   pointer events para funcionar no computador e no tablet. */
let _pfDrag = null;
function _pfArmarArraste(head) {
  head.addEventListener('pointerdown', e => {
    // não iniciar arraste ao tocar nos botões de ação (📤 / 🗑) nem na seta de recolher
    if (e.target.closest('.pf-bloco-acoes') || e.target.closest('.pf-bloco-toggle')) return;
    if (e.button != null && e.button !== 0) return;
    const bloco = head.closest('.pf-bloco');
    const grid = document.getElementById('pf-blocos');
    if (!bloco || !grid) return;
    _pfDrag = {
      bloco, grid, head,
      startX: e.clientX, startY: e.clientY,
      ativo: false, ghost: null, pid: e.pointerId
    };
    try { head.setPointerCapture(e.pointerId); } catch (_) {}
    head.addEventListener('pointermove', _pfArrasteMove);
    head.addEventListener('pointerup', _pfArrasteFim);
    head.addEventListener('pointercancel', _pfArrasteFim);
  });
}
function _pfArrasteMove(e) {
  const d = _pfDrag;
  if (!d) return;
  if (!d.ativo) {
    if (Math.abs(e.clientX - d.startX) < 6 && Math.abs(e.clientY - d.startY) < 6) return;
    d.ativo = true;
    d.bloco.classList.add('pf-arrastando');
    document.body.classList.add('pf-arraste-on');
  }
  e.preventDefault();
  // descobre o bloco sob o dedo/ponteiro e reordena ao vivo
  d.bloco.style.pointerEvents = 'none';
  const alvoEl = document.elementFromPoint(e.clientX, e.clientY);
  d.bloco.style.pointerEvents = '';
  const alvo = alvoEl && alvoEl.closest ? alvoEl.closest('.pf-bloco') : null;
  if (alvo && alvo !== d.bloco && alvo.parentElement === d.grid) {
    const r = alvo.getBoundingClientRect();
    const antes = (e.clientY < r.top + r.height / 2);
    if (antes) d.grid.insertBefore(d.bloco, alvo);
    else d.grid.insertBefore(d.bloco, alvo.nextSibling);
  }
}
function _pfArrasteFim(e) {
  const d = _pfDrag;
  if (!d) return;
  d.head.removeEventListener('pointermove', _pfArrasteMove);
  d.head.removeEventListener('pointerup', _pfArrasteFim);
  d.head.removeEventListener('pointercancel', _pfArrasteFim);
  try { d.head.releasePointerCapture(d.pid); } catch (_) {}
  _pfDrag = null;
  document.body.classList.remove('pf-arraste-on');
  if (!d.ativo) return;
  d.bloco.classList.remove('pf-arrastando');
  // grava a nova ordem a partir da ordem atual no DOM
  const nova = [];
  d.grid.querySelectorAll('.pf-bloco[data-amb]').forEach(b => { if (b.dataset.amb) nova.push(b.dataset.amb); });
  pedidoFlores.ambientes_ordem = nova;
  _ambientesRender = nova.slice();
  salvarPedidoFlores();
}

function _onFlorNome(e) {
  const l = pedidoFlores.linhas[+e.target.dataset.idx];
  if (!l) return;
  l.flor = e.target.value;
  _salvarPedidoFloresDebounce();
}
function _onFlorNomeBlur(e) {
  const idx = +e.target.dataset.idx;
  const l = pedidoFlores.linhas[idx];
  if (!l) return;
  const cap = _capPrimeira(e.target.value);
  l.flor = cap;
  // a mesma flor aparece em vários blocos (um por ambiente) → sincroniza os campos
  const cont = document.getElementById('pag-flores-conteudo');
  if (cont) cont.querySelectorAll('.pf-fl-nome[data-idx="' + idx + '"]').forEach(inp => { if (inp !== e.target || inp.value !== cap) inp.value = cap; });
  _salvarPedidoFloresDebounce();
}
function _onFlorQtd(e) {
  const l = pedidoFlores.linhas[+e.target.dataset.idx];
  if (!l) return;
  const amb = e.target.dataset.amb;
  if (!l.qtds) l.qtds = {};
  const v = e.target.value;
  if (v === '') l.qtds[amb] = '';
  else { const n = parseFloat(v); l.qtds[amb] = isNaN(n) ? '' : n; }
  _pfLiveTotais();
  _salvarPedidoFloresDebounce();
}
function _onFlorForn(e) {
  const idx = +e.target.dataset.idx;
  const l = pedidoFlores.linhas[idx];
  if (!l) return;
  l.fornecedor = e.target.value;
  // sincroniza o fornecedor nos outros blocos e na lista principal (mesma flor) + etiquetas
  const cont = document.getElementById('pag-flores-conteudo');
  if (cont) cont.querySelectorAll('.pf-fl-forn[data-idx="' + idx + '"], .pf-todas-forn[data-idx="' + idx + '"]').forEach(s => { if (s !== e.target) s.value = e.target.value; });
  renderFornbar();
  salvarPedidoFlores();
}

/* Atualiza só os totais (sem tocar nos campos que estão sendo digitados) */
function _pfLiveTotais() {
  renderPfMetrics();
  renderFornbar();
  const cont = document.getElementById('pag-flores-conteudo');
  if (!cont) return;
  cont.querySelectorAll('.pf-bloco[data-amb]').forEach(b => {
    const rod = b.querySelector('.pf-bloco-rodape');
    if (rod) rod.textContent = 'Maços: ' + _qtdAmbiente(b.dataset.amb);
  });
  // mantém a tabela "Todas as flores" em dia sem re-renderizar (não perde o foco)
  cont.querySelectorAll('.pf-todas-q[data-idx]').forEach(c => {
    const l = pedidoFlores.linhas[+c.dataset.idx];
    if (l) { const q = _qtdTotalFlor(l); c.textContent = q || '—'; }
  });
  cont.querySelectorAll('.pf-todas-total[data-idx]').forEach(c => {
    const l = pedidoFlores.linhas[+c.dataset.idx];
    if (l) { const t = _rowTotalFlor(l); c.textContent = t > 0 ? fmt(t) : '—'; }
  });
}

/* ── ADICIONAR / MOVER / REMOVER FLORES ─────────────────────── */
/* Acha a flor pelo nome (ignorando maiúsculas); junta as repetidas numa linha só */
function _acharFlorPorNome(nome) {
  const alvo = nome.trim().toLowerCase();
  return (pedidoFlores.linhas || []).find(l => (l.flor || '').trim().toLowerCase() === alvo) || null;
}

function addFlorAmbiente(amb, nome) {
  nome = _capPrimeira(nome);
  if (!nome) return;
  let l = _acharFlorPorNome(nome);
  if (l) { if (!l.qtds) l.qtds = {}; if (!(amb in l.qtds)) l.qtds[amb] = ''; }
  else pedidoFlores.linhas.push({ flor: nome, fornecedor: '', qtds: { [amb]: '' }, preco: 0 });
  salvarPedidoFlores();
  renderPedidoFlores();
}

function colarFloresAmbiente(amb, texto) {
  const nomes = (texto || '').split('\n').map(s => s.trim()).filter(Boolean);
  if (!nomes.length) { toast('Escreva ao menos uma flor (uma por linha).', 'erro'); return; }
  nomes.forEach(n => {
    const nome = _capPrimeira(n);
    let l = _acharFlorPorNome(nome);
    if (l) { if (!l.qtds) l.qtds = {}; if (!(amb in l.qtds)) l.qtds[amb] = ''; }
    else pedidoFlores.linhas.push({ flor: nome, fornecedor: '', qtds: { [amb]: '' }, preco: 0 });
  });
  salvarPedidoFlores();
  renderPedidoFlores();
  toast(nomes.length === 1 ? '1 flor adicionada ✓' : nomes.length + ' flores adicionadas ✓');
}

/* Tira a flor de UM ambiente. NUNCA remove da lista principal, mesmo que ela
   fique sem nenhum ambiente — nesse caso vai para "A distribuir" (ela pode
   ainda entrar em outro lugar depois). Para tirar a flor do pedido inteiro,
   use o × na lista "Todas as flores". */
function removerFlorAmbiente(idx, amb) {
  const l = pedidoFlores.linhas[idx];
  if (!l) return;
  if (l.qtds) delete l.qtds[amb];
  salvarPedidoFlores();
  renderPedidoFlores();
}

/* Remove a flor inteira do pedido (usado no "A distribuir" e no hub) */
function removerFlorLinha(idx) {
  pedidoFlores.linhas.splice(idx, 1);
  salvarPedidoFlores();
  renderPedidoFlores();
}

function moverFlorParaAmbiente(idx, amb) {
  const l = pedidoFlores.linhas[idx];
  if (!l) return;
  if (!l.qtds) l.qtds = {};
  if (!(amb in l.qtds)) l.qtds[amb] = '';
  salvarPedidoFlores();
  renderPedidoFlores();
}

/* ── AMBIENTES EXTRAS ───────────────────────────────────────── */
function addAmbienteExtra() {
  const nome = _capPrimeira(prompt('Nome do novo ambiente:') || '');
  if (!nome) return;
  if (_ambientesAtivos().indexOf(nome) >= 0) { toast('Esse ambiente já existe.', 'erro'); return; }
  pedidoFlores.ambientes_extra.push(nome);
  salvarPedidoFlores();
  renderPedidoFlores();
}
function removerAmbienteExtra(amb) {
  if (!amb) return;
  const tem = _floresDoAmbiente(amb).length;
  if (tem && !confirm('O ambiente "' + amb + '" tem flores lançadas. Remover mesmo assim? As flores continuam na lista principal.')) return;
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
   HUB DO FORNECEDOR: abrir um fornecedor, ver/editar as flores
   dele, adicionar ou atribuir em lote, e enviar o pedido.
   ============================================================ */
let _pfFeForn = '';

function abrirFornHub(nome) {
  _pfFeForn = nome || '';
  pfFeRender();
  const p = document.getElementById('pf-forn-edit-pop');
  if (p) p.style.display = 'flex';
}
function pfFeFechar() {
  const p = document.getElementById('pf-forn-edit-pop');
  if (p) p.style.display = 'none';
  renderPedidoFlores();
}

function _pfFeLinhas() {
  return (pedidoFlores.linhas || [])
    .map((l, i) => ({ l, i }))
    .filter(o => _grupoForn(o.l) === _pfFeForn);
}

function pfFeRender() {
  const ehSemForn = _pfFeForn === PF_SEM_FORN;
  const tit = document.getElementById('pf-fe-titulo');
  const sub = document.getElementById('pf-fe-sub');
  const lista = document.getElementById('pf-fe-lista');
  const boxAdd = document.getElementById('pf-fe-add');
  const boxAtrib = document.getElementById('pf-fe-atribuir');
  if (tit) tit.textContent = _pfFeForn;

  const linhas = _pfFeLinhas();
  if (sub) sub.textContent = linhas.length + (linhas.length === 1 ? ' flor neste fornecedor' : ' flores neste fornecedor');

  if (lista) {
    lista.innerHTML = linhas.map(o => {
      const q = _qtdTotalFlor(o.l);
      return '<div class="ff-row pf-fe-row">' +
        '<span class="pf-fe-nome">' + _esc(o.l.flor || '(sem nome)') + '</span>' +
        '<span class="pf-fe-q">' + (q || '—') + '</span>' +
        '<button class="rm-btn" title="Remover esta flor do pedido" onclick="pfFeRemover(' + o.i + ')">×</button>' +
      '</div>';
    }).join('') || '<div class="pf-chip pf-chip-vazio">Nenhuma flor ainda. Adicione abaixo.</div>';
  }

  // Fornecedor real → adicionar em lote. "(sem fornecedor)" → atribuir todas a alguém.
  if (boxAdd) boxAdd.style.display = ehSemForn ? 'none' : 'block';
  if (boxAtrib) boxAtrib.style.display = ehSemForn ? 'block' : 'none';

  if (!ehSemForn) {
    const selAmb = document.getElementById('pf-fe-amb');
    if (selAmb) {
      selAmb.innerHTML = '<option value="">(sem ambiente por enquanto — fica só na lista)</option>' +
        _ambientesAtivos().map(a => '<option value="' + _esc(a) + '">' + _esc(a) + '</option>').join('');
    }
    const ta = document.getElementById('pf-fe-txt');
    if (ta) ta.value = '';
  } else {
    const selAtr = document.getElementById('pf-fe-atrib');
    if (selAtr) {
      selAtr.innerHTML = '<option value="">escolha um fornecedor…</option>' +
        fornecedoresFlores.map(f => '<option value="' + _esc(f.nome) + '">' + _esc(f.nome) + '</option>').join('');
    }
  }
}

function pfFeAddLote() {
  if (_pfFeForn === PF_SEM_FORN) return;
  const ta = document.getElementById('pf-fe-txt');
  const selAmb = document.getElementById('pf-fe-amb');
  const amb = selAmb ? selAmb.value : '';
  const nomes = (ta ? ta.value : '').split('\n').map(s => s.trim()).filter(Boolean);
  if (!nomes.length) { toast('Escreva ao menos uma flor (uma por linha).', 'erro'); return; }
  nomes.forEach(n => {
    const nome = _capPrimeira(n);
    let l = _acharFlorPorNome(nome);
    if (!l) { l = { flor: nome, fornecedor: _pfFeForn, qtds: {}, preco: 0 }; pedidoFlores.linhas.push(l); }
    else l.fornecedor = _pfFeForn;
    if (!l.qtds) l.qtds = {};
    if (amb && !(amb in l.qtds)) l.qtds[amb] = '';
  });
  salvarPedidoFlores();
  pfFeRender();
  toast(nomes.length + (nomes.length === 1 ? ' flor adicionada ✓' : ' flores adicionadas ✓'));
}

function pfFeAtribuirTodas() {
  const sel = document.getElementById('pf-fe-atrib');
  const novo = sel ? sel.value : '';
  if (!novo) { toast('Escolha um fornecedor.', 'erro'); return; }
  _pfFeLinhas().forEach(o => { o.l.fornecedor = novo; });
  salvarPedidoFlores();
  _pfFeForn = novo;       // agora acompanhamos o fornecedor escolhido
  pfFeRender();
  toast('Flores atribuídas a ' + novo + ' ✓');
}

function pfFeRemover(idx) {
  const l = pedidoFlores.linhas[idx];
  if (!l) return;
  if (!confirm('Remover "' + (l.flor || 'esta flor') + '" do pedido?')) return;
  pedidoFlores.linhas.splice(idx, 1);
  salvarPedidoFlores();
  pfFeRender();
}

function pfFeCopiar()    { if (_pfPrepararFornecedor(_pfFeForn)) copiarVistaTexto(); }
function pfFeImagem()    { if (_pfPrepararFornecedor(_pfFeForn)) exportarVistaImagem(); }
function pfFeCopiarImg() { if (_pfPrepararFornecedor(_pfFeForn)) copiarVistaImagem(); }
function pfFePDF()       { if (_pfPrepararFornecedor(_pfFeForn)) exportarVistaPDF(); }

/* ============================================================
   VISÕES PARA ENVIAR: por fornecedor e por ambiente
   (texto para WhatsApp + imagem PNG + PDF)
   ============================================================ */
let _pfVistaTexto = '';
let _pfVistaArq   = 'lista';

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

/* Prepara o cartão de exportação + texto do pedido de um fornecedor.
   Retorna false (com aviso) se não houver nada. NÃO abre popup visível. */
function _pfPrepararFornecedor(nome) {
  const linhas = (pedidoFlores.linhas || [])
    .filter(l => _grupoForn(l) === nome)
    .map(l => ({ flor: (l.flor || '').trim() || '(sem nome)', qtd: _qtdTotalFlor(l) }));
  if (!linhas.length) { toast('Nenhuma flor para "' + nome + '".', 'erro'); return false; }

  const cab = _pfCab();
  let txt = 'Pedido de flores — ' + nome + '\n' + cab.nome + (cab.data ? ' · ' + cab.data : '') + '\n\n';
  linhas.forEach(x => { txt += '• ' + x.flor + (x.qtd ? ': ' + x.qtd : '') + '\n'; });
  _pfVistaTexto = txt.trim();
  _pfVistaArq = 'pedido-' + _pfSlug(nome);

  const rows = linhas.map(x =>
    '<tr><td style="padding:9px 0;border-bottom:1px solid #eee">' + _esc(x.flor) + '</td>' +
    '<td style="padding:9px 0;border-bottom:1px solid #eee;text-align:right;font-weight:600">' + (x.qtd || '—') + '</td></tr>').join('');
  const body = _pfCardCabecalho('Pedido de flores', nome, cab) +
    '<table style="width:100%;border-collapse:collapse;font-size:15px"><thead><tr>' +
      _pfThEsq('Flor') + _pfThDir('Qtd', '70px') +
    '</tr></thead><tbody>' + rows + '</tbody></table>' + _pfCardRodape();

  const card = document.getElementById('pf-export-card');
  if (card) card.innerHTML = body;
  return true;
}

/* Vista de um ambiente: mostra na tela (popup) e prepara exportação */
function abrirVistaAmbiente(nome) {
  const linhas = _floresDoAmbiente(nome)
    .map(o => ({ flor: (o.l.flor || '').trim() || '(sem nome)', forn: (o.l.fornecedor || '').trim() || '—', qtd: parseFloat((o.l.qtds || {})[nome]) || 0 }));
  if (!linhas.length) { toast('Nenhuma flor em "' + nome + '".', 'erro'); return; }

  const cab = _pfCab();
  const totalQtd = linhas.reduce((s, x) => s + x.qtd, 0);
  let txt = nome + ' — ' + cab.nome + (cab.data ? ' · ' + cab.data : '') + '\n\n';
  linhas.forEach(x => { txt += '• ' + x.flor + (x.qtd ? ': ' + x.qtd : '') + (x.forn !== '—' ? ' (' + x.forn + ')' : '') + '\n'; });
  _pfVistaTexto = txt.trim();
  _pfVistaArq = 'ambiente-' + _pfSlug(nome);

  const rows = linhas.map(x =>
    '<tr><td style="padding:9px 0;border-bottom:1px solid #eee">' + _esc(x.flor) + '</td>' +
    '<td style="padding:9px 0;border-bottom:1px solid #eee;color:#888;font-size:13px">' + _esc(x.forn) + '</td>' +
    '<td style="padding:9px 0;border-bottom:1px solid #eee;text-align:right;font-weight:600">' + (x.qtd || '—') + '</td></tr>').join('');
  const body = _pfCardCabecalho('Flores por ambiente', nome, cab) +
    '<table style="width:100%;border-collapse:collapse;font-size:15px"><thead><tr>' +
      _pfThEsq('Flor') + _pfThEsq('Fornecedor') + _pfThDir('Qtd', '60px') +
    '</tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div style="margin-top:14px;text-align:right;font-size:13px;color:#3d5a47;font-weight:600">Total de unidades: ' + totalQtd + '</div>' +
    _pfCardRodape();

  const card = document.getElementById('pf-view-card');
  if (card) card.innerHTML = body;
  const exp = document.getElementById('pf-export-card');
  if (exp) exp.innerHTML = body;
  const pop = document.getElementById('pf-view-pop');
  if (pop) pop.style.display = 'flex';
}

function fecharVistaFlores() {
  const pop = document.getElementById('pf-view-pop');
  if (pop) pop.style.display = 'none';
}

/* Copia texto pra área de transferência, com fallback pra navegadores antigos */
async function _copiarTexto(txt, msg) {
  txt = txt || '';
  try {
    await navigator.clipboard.writeText(txt);
    toast(msg || 'Copiado ✓');
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) {}
    document.body.removeChild(ta);
    toast(ok ? (msg || 'Copiado ✓') : 'Não consegui copiar automaticamente.', ok ? '' : 'erro');
  }
}

function copiarVistaTexto() { _copiarTexto(_pfVistaTexto || '', 'Lista copiada ✓ cole no WhatsApp'); }

async function _vistaCanvas() {
  const card = document.getElementById('pf-export-card');
  if (!card || !card.innerHTML || typeof html2canvas === 'undefined') return null;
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

/* Copia a imagem para a área de transferência (colar direto no WhatsApp) */
async function copiarVistaImagem() {
  if (!(navigator.clipboard && window.ClipboardItem)) {
    toast('Seu navegador não permite copiar imagem. Use "Imagem" para salvar.', 'erro');
    return;
  }
  try {
    const gerarBlob = async () => {
      const c = await _vistaCanvas();
      if (!c) throw new Error('sem canvas');
      return await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('sem blob')), 'image/png'));
    };
    // ClipboardItem com Promise<Blob> mantém o gesto do clique (compatível com mais navegadores)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': gerarBlob() })]);
    toast('Imagem copiada ✓ cole no WhatsApp');
  } catch (e) {
    console.error(e);
    toast('Não consegui copiar a imagem aqui. Use "Imagem" para salvar.', 'erro');
  }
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
