/* ============================================================
   painel-descritivo.js — Aba "Descritivo" do painel
   ============================================================ */

let _descTimer = null;

/* ============================================================
   Histórico de desfazer/refazer (Ctrl+Z / Ctrl+Y) confiável.
   Guarda snapshots do HTML e restaura exatamente como estava —
   necessário porque as edições por JS quebram o "desfazer" nativo.
   ============================================================ */
function criarHistorico(doc, getHtml, setHtml) {
  let undo = [getHtml()];
  let redo = [];
  let timer = null;
  let restaurando = false;

  function snap() {
    if (restaurando) return;
    const atual = getHtml();
    if (atual === undo[undo.length - 1]) return;   // nada mudou
    undo.push(atual);
    if (undo.length > 60) undo.shift();
    redo = [];
  }

  // Observa qualquer mudança no documento (digitação, botões, imagens) e
  // agenda um snapshot pouco depois de a pessoa parar de mexer.
  const obs = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(snap, 500);
  });
  obs.observe(doc, { childList: true, subtree: true, characterData: true, attributes: true });

  function restaura(html) {
    restaurando = true;
    setHtml(html);
    setTimeout(() => { restaurando = false; }, 80);   // ignora as mutações da restauração
  }

  const api = {
    reset(html) { clearTimeout(timer); undo = [html != null ? html : getHtml()]; redo = []; },
    desfazer() {
      clearTimeout(timer); snap();
      if (undo.length <= 1) return;
      redo.push(undo.pop());
      restaura(undo[undo.length - 1]);
    },
    refazer() {
      if (!redo.length) return;
      const h = redo.pop(); undo.push(h); restaura(h);
    },
  };

  doc.addEventListener('keydown', (e) => {
    const z = (e.key === 'z' || e.key === 'Z');
    const y = (e.key === 'y' || e.key === 'Y');
    if ((e.ctrlKey || e.metaKey) && z && !e.shiftKey) { e.preventDefault(); api.desfazer(); }
    else if ((e.ctrlKey || e.metaKey) && (y || (z && e.shiftKey))) { e.preventDefault(); api.refazer(); }
  });

  return api;
}

function carregarDescritivo() {
  if (!eventoAtual) return;
  const CHAVE = 'desc-v1-' + eventoAtual.id;
  const doc   = document.getElementById('descritivo-doc');

  const daNuvem = eventoAtual.descritivo_html;          // salvo no banco (vale para todos os aparelhos)
  const local   = localStorage.getItem(CHAVE);          // salvo só neste aparelho

  if (daNuvem) {
    // A nuvem é a fonte da verdade — vale em qualquer aparelho
    doc.innerHTML = daNuvem;
    _guardarLocal(CHAVE, daNuvem);
  } else if (local) {
    // Ainda não está na nuvem, mas este aparelho tem uma edição local
    // (ex.: o que foi editado no tablet) → usa e migra para a nuvem
    doc.innerHTML = local;
    salvarDescritivoNuvem(local, true);
  } else {
    // Nada salvo ainda → gera o modelo. NÃO salva na nuvem até a Bruna editar,
    // para não sobrescrever uma edição feita em outro aparelho.
    doc.innerHTML = templateDescritivo(eventoAtual);
    _guardarLocal(CHAVE, doc.innerHTML);
  }

  _migrarFichaLigada(doc);   // descritivos antigos: transforma Local/Convidados em campos ligados
  _bindDescInput(doc, CHAVE);
  _initNudge();
  _initAtalhosImg();
  _carregarNotasDesc();

  if (!doc._hist) {
    doc._hist = criarHistorico(doc, _htmlDescritivoLimpo, (h) => { doc.innerHTML = h; _salvarDescritivo(); });
  }
  doc._hist.reset(_htmlDescritivoLimpo());
}

/* Ajuste fino da posição das imagens com as setas do teclado
   (1px por seta, 10px com Shift). Move todas as selecionadas. */
function _initNudge() {
  if (document._descNudgeOn) return;
  document._descNudgeOn = true;
  document.addEventListener('keydown', (e) => {
    if (!_imgSel || !_imgSel.length) return;
    const pag = document.getElementById('pag-descritivo');
    if (!pag || !pag.classList.contains('active')) return;
    const ae = document.activeElement;
    const tag = (ae && ae.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (ae && ae.id === 'desc-notas-txt') return;   // digitando nas anotações
    let dx = 0, dy = 0;
    if (e.key === 'ArrowLeft') dx = -1;
    else if (e.key === 'ArrowRight') dx = 1;
    else if (e.key === 'ArrowUp') dy = -1;
    else if (e.key === 'ArrowDown') dy = 1;
    else return;
    e.preventDefault();
    const passo = e.shiftKey ? 10 : 1;
    _imgSel.forEach(w => {
      w.style.left = ((parseFloat(w.style.left) || 0) + dx * passo) + 'px';
      w.style.top  = ((parseFloat(w.style.top) || 0) + dy * passo) + 'px';
    });
    _salvarDescritivo();
  });
}

/* ── BLOCO DE ANOTAÇÕES PARTICULARES (ao lado do descritivo) ──────
   Campo rico (contenteditable): aceita negrito, cor, grifo etc.
   Salvo em events.descritivo_notas — NÃO entra no descritivo do cliente.
   Calcula estilo OneNote: "2+2=" + espaço → insere o resultado. ── */
let _notasDescTimer = null;

function _carregarNotasDesc() {
  const el = document.getElementById('desc-notas-txt');
  if (!el || !eventoAtual) return;
  const val = eventoAtual.descritivo_notas || '';
  el.innerHTML = _pareceHtml(val) ? val : _textoParaHtml(val);
  _padNotasCE(el);
  if (el._notasOn) return;
  el._notasOn = true;
  el.addEventListener('input', () => {
    _padNotasCE(el);
    clearTimeout(_notasDescTimer);
    _notasDescTimer = setTimeout(_salvarNotasDesc, 800);
  });
  el.addEventListener('keydown', _notasCalcKeydownCE);
  // clicar em qualquer linha (mesmo em branco) precisa das linhas já existirem:
  // preenche a altura ANTES de o clique posicionar o cursor
  el.addEventListener('pointerdown', () => _padNotasCE(el));
  if (window.ResizeObserver) new ResizeObserver(() => _padNotasCE(el)).observe(el);
}

const _pareceHtml = (v) => /<[a-z][\s\S]*>/i.test(v);
const _escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const _textoParaHtml = (v) =>
  (v || '').split('\n').map(l => '<div>' + (l ? _escHtml(l) : '<br>') + '</div>').join('') || '<div><br></div>';
const _linhaVazia = () => { const d = document.createElement('div'); d.appendChild(document.createElement('br')); return d; };

/* Preenche o fim do bloco com linhas em branco até encher a altura visível,
   para dar pra clicar e escrever em qualquer linha ao lado do descritivo. */
function _padNotasCE(el) {
  let guarda = 0;
  while (el.scrollHeight < el.clientHeight && guarda++ < 400) {
    el.appendChild(_linhaVazia());
  }
}

/* HTML sem as linhas em branco do FIM (as do meio, antes de um texto, ficam) */
function _notasHtmlLimpo(el) {
  const c = el.cloneNode(true);
  let last;
  while ((last = c.lastChild)) {
    const vazio = ((last.textContent || '').replace(/ /g, '').trim() === '');
    if (vazio) c.removeChild(last); else break;
  }
  return c.innerHTML;
}

async function _salvarNotasDesc() {
  const el = document.getElementById('desc-notas-txt');
  if (!el || !eventoAtual) return;
  const limpo = _notasHtmlLimpo(el);
  eventoAtual.descritivo_notas = limpo;
  await sb.from('events').update({ descritivo_notas: limpo }).eq('id', eventoAtual.id);
}

/* Texto da linha atual até o cursor (não cruza para outras linhas) */
function _textoLinhaAteCursor(range, root) {
  let bloco = range.startContainer;
  if (bloco.nodeType === 3) bloco = bloco.parentElement;
  while (bloco && bloco !== root && getComputedStyle(bloco).display !== 'block') bloco = bloco.parentElement;
  if (!bloco || bloco === root) {
    return (range.startContainer.textContent || '').slice(0, range.startOffset);
  }
  const rr = document.createRange();
  rr.selectNodeContents(bloco);
  rr.setEnd(range.startContainer, range.startOffset);
  return rr.toString();
}

/* Ao dar Espaço (ou Enter) logo depois de um "=", calcula a conta daquela linha */
function _notasCalcKeydownCE(e) {
  if (e.key !== ' ' && e.key !== 'Enter') return;
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  const antes = _textoLinhaAteCursor(range, e.currentTarget);
  if (antes.slice(-1) !== '=') return;                  // só age logo após o "="

  // pega a expressão SÓ na linha atual (não cruza linhas → não junta números de cima)
  const m = antes.slice(0, -1).match(/[-+*/×÷^().,%\d \t]*$/);
  if (!m) return;
  const expr = m[0].trim();
  if (!expr || !/\d/.test(expr)) return;

  const conv = expr
    .replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/')
    .replace(/\^/g, '**').replace(/%/g, '/100');
  if (!/^[\d+\-*/.()\s]+$/.test(conv)) return;          // segurança: só matemática

  let r;
  try { r = Function('"use strict";return (' + conv + ')')(); } catch (_) { return; }
  if (typeof r !== 'number' || !isFinite(r)) return;
  r = Math.round((r + Number.EPSILON) * 1e6) / 1e6;
  const out = r.toLocaleString('pt-BR', { maximumFractionDigits: 6 });

  e.preventDefault();
  document.execCommand('insertText', false, out + (e.key === ' ' ? ' ' : ''));
  if (e.key === 'Enter') document.execCommand('insertParagraph');
  clearTimeout(_notasDescTimer);
  _notasDescTimer = setTimeout(_salvarNotasDesc, 600);
}

/* ── FORMATAÇÃO DE TEXTO (vale para o descritivo E para as anotações) ──
   Age sobre o campo editável que está com a seleção/foco. ── */
const _EDITAVEIS_SEL = '#descritivo-doc,#desc-notas-txt,#anotacoes-doc';
function _editavelAtivo() {
  const a = document.activeElement;
  if (a && (a.id === 'descritivo-doc' || a.id === 'desc-notas-txt' || a.id === 'anotacoes-doc')) return a;
  const sel = window.getSelection();
  if (sel && sel.rangeCount) {
    let n = sel.anchorNode;
    if (n && n.nodeType === 3) n = n.parentElement;
    const doc = n && n.closest ? n.closest(_EDITAVEIS_SEL) : null;
    if (doc) return doc;
  }
  return document.getElementById('descritivo-doc');
}
function _salvarEditavel(el) {
  if (el && el.id === 'desc-notas-txt') { _padNotasCE(el); _salvarNotasDesc(); }
  else if (el && el.id === 'anotacoes-doc') { if (typeof _salvarAnotacoesPag === 'function') _salvarAnotacoesPag(); }
  else if (typeof _salvarDescritivo === 'function') _salvarDescritivo();
}
function fmtDesc(cmd, val) {
  const alvo = _editavelAtivo();
  try { document.execCommand('styleWithCSS', false, true); } catch (e) {}
  document.execCommand(cmd, false, val || null);
  _salvarEditavel(alvo);
}
function grifarDesc(cor) {
  const alvo = _editavelAtivo();
  try { document.execCommand('styleWithCSS', false, true); } catch (e) {}
  if (!document.execCommand('hiliteColor', false, cor)) document.execCommand('backColor', false, cor);
  _salvarEditavel(alvo);
}
function limparFormatoDesc() {
  const alvo = _editavelAtivo();
  try { document.execCommand('styleWithCSS', false, true); } catch (e) {}
  document.execCommand('removeFormat', false, null);
  document.execCommand('hiliteColor', false, 'transparent');
  _salvarEditavel(alvo);
}

/* Guarda a última seleção feita dentro do descritivo/anotações, porque abrir o
   seletor de tamanho tira o foco do campo e apagaria a seleção. */
let _selRange = null, _selDoc = null;
document.addEventListener('selectionchange', () => {
  const s = window.getSelection();
  if (!s || !s.rangeCount) return;
  let n = s.anchorNode;
  if (n && n.nodeType === 3) n = n.parentElement;
  const doc = n && n.closest ? n.closest(_EDITAVEIS_SEL) : null;
  if (doc) { _selRange = s.getRangeAt(0).cloneRange(); _selDoc = doc; }
});

/* Aplica um tamanho de fonte EXATO em px ao texto selecionado.
   Usa o truque font size=7 → span com o px desejado (px de verdade, não a escala 1–7). */
function fmtTamanhoPx(px) {
  if (!px) return;
  const alvo = _selDoc || _editavelAtivo();
  if (!alvo) return;
  alvo.focus();
  if (_selRange) {
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(_selRange);
  }
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) { toast('Selecione o texto primeiro.', 'erro'); return; }
  document.execCommand('styleWithCSS', false, false);
  document.execCommand('fontSize', false, '7');
  alvo.querySelectorAll('font[size="7"]').forEach(f => {
    const span = document.createElement('span');
    span.style.fontSize = px;
    while (f.firstChild) span.appendChild(f.firstChild);
    f.replaceWith(span);
  });
  _salvarEditavel(alvo);
}

function preencherDescritivo() {
  if (!eventoAtual) { toast('Nenhum evento aberto.', 'erro'); return; }
  if (!confirm('Substituir o descritivo atual pelos dados do formulário?')) return;
  const CHAVE = 'desc-v1-' + eventoAtual.id;
  const doc   = document.getElementById('descritivo-doc');
  doc.innerHTML = templateDescritivo(eventoAtual);
  _guardarLocal(CHAVE, doc.innerHTML);
  salvarDescritivoNuvem(doc.innerHTML);
  _bindDescInput(doc, CHAVE);
}

let _descDoc = null;
let _descChave = null;
let _imgSel = [];        // imagens selecionadas (permite várias)
let _arrasto = null;     // estado de arraste/redimensionamento
let _multiSel = false;   // modo "selecionar várias" (útil no toque)
let _guias = [];         // linhas-guia de alinhamento (estilo Canva)
const _SNAP = 6;         // tolerância em px para alinhar posição
const _SNAPH = 24;       // tolerância em px para igualar a ALTURA da foto vizinha

/* Liga o salvamento automático + colar/arrastar/redimensionar imagens */
function _bindDescInput(doc, CHAVE) {
  _descDoc = doc;
  _descChave = CHAVE;
  _imgSel = [];
  doc.oninput       = _salvarDescritivo;
  doc.onpaste       = _colarNoDescritivo;
  doc.onpointerdown = _descPointerDown;
  doc.onclick       = _descClick;
  doc.onkeydown     = _descTecla;
  doc.onbeforeinput = _descBeforeInput;
  // Campos "ligados" da ficha (Local / Convidados): editar aqui atualiza a coluna e o card
  if (!doc._fichaBound) {
    doc._fichaBound = true;
    doc.addEventListener('input', _onFichaInput);
  }
}

/* ── FICHA LIGADA (Local / Convidados) ───────────────────────────
   Esses dois valores da ficha do descritivo são espelhados nas colunas
   do evento (local_evento / num_convidados). Ao editá-los aqui, salvamos
   na coluna — assim o card da lista e a aba de informações ficam em dia.
   A Data NÃO entra aqui: na ficha ela aparece por extenso e lê-la de volta
   como data seria frágil; continua sendo editada no campo próprio. ── */
let _fichaTimer = null;

function _onFichaInput(e) {
  const span = e.target && e.target.closest ? e.target.closest('.ds-ficha-val') : null;
  if (!span) return;
  const campo = span.getAttribute('data-campo');
  if (!campo) return;
  // mostra/esconde o " pessoas" conforme houver número
  if (campo === 'num_convidados') {
    const suf = span.parentElement && span.parentElement.querySelector('.ds-ficha-suf');
    if (suf) suf.style.display = (span.textContent || '').replace(/\D/g, '') ? '' : 'none';
  }
  clearTimeout(_fichaTimer);
  _fichaTimer = setTimeout(() => _salvarFichaCampo(campo, span), 700);
}

async function _salvarFichaCampo(campo, span) {
  if (!eventoAtual || !span) return;
  let valor;
  if (campo === 'num_convidados') {
    const dig = (span.textContent || '').replace(/\D/g, '');
    valor = dig ? parseInt(dig, 10) : null;
  } else {
    const t = (span.textContent || '').trim();
    valor = (t && t !== '—') ? t : null;
  }

  eventoAtual[campo] = valor;

  // mantém a aba "Informações" em sincronia (se o campo estiver na tela)
  const inputId = campo === 'local_evento' ? 'local' : (campo === 'num_convidados' ? 'pessoas' : null);
  if (inputId) { const el = document.getElementById(inputId); if (el) el.value = (valor == null ? '' : valor); }

  const upd = {}; upd[campo] = valor;
  const { error } = await sb.from('events').update(upd).eq('id', eventoAtual.id);
  if (error) { console.error('salvar ficha ' + campo, error); }
}

/* Converte a ficha de descritivos ANTIGOS (texto puro) nos campos ligados,
   preservando o valor que já estava escrito. Roda em memória a cada abertura;
   não salva sozinho — a 1ª edição da Bruna persiste o formato novo. */
function _migrarFichaLigada(doc) {
  try {
    const grid = doc.querySelector('.ds-ficha-grid');
    if (!grid) return;
    Array.from(grid.children).forEach((cel) => {
      if (cel.querySelector && cel.querySelector('.ds-ficha-val')) return;  // já migrado
      const strong = cel.querySelector && cel.querySelector('strong');
      if (!strong) return;
      const rotulo = (strong.textContent || '').trim().toLowerCase();
      let campo = null, soNumero = false;
      if (rotulo.indexOf('local') === 0)      { campo = 'local_evento'; }
      else if (rotulo.indexOf('convidado') === 0) { campo = 'num_convidados'; soNumero = true; }
      if (!campo) return;

      // valor atual = tudo que vem depois do rótulo (preserva o que a Bruna digitou)
      let bruto = (cel.textContent || '').replace(strong.textContent, '').trim();
      if (bruto === '—') bruto = '';
      let valor = bruto, sufixo = '';
      if (soNumero) {
        const dig = bruto.replace(/\D/g, '');
        valor = dig;
        sufixo = '<span class="ds-ficha-suf" contenteditable="false"' + (dig ? '' : ' style="display:none"') + '> pessoas</span>';
      }
      const esc = (valor || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      cel.innerHTML = '<strong>' + strong.textContent + '</strong> ' +
        '<span class="ds-ficha-val" data-campo="' + campo + '" contenteditable="true" data-placeholder="—">' + esc + '</span>' + sufixo;
    });
  } catch (e) { /* nunca trava a abertura do descritivo */ }
}

/* Digitar (espaço/letra) com uma seleção que ATRAVESSA blocos diferentes: o padrão do
   navegador funde os blocos (puxa o subtítulo pra dentro da lista). Aqui apagamos a
   seleção mantendo os blocos separados e inserimos o caractere só na linha inicial. */
function _bloco(node) {
  let x = node && node.nodeType === 3 ? node.parentNode : node;
  return x && x.closest ? x.closest('li, p, div, h1, h2, h3, h4') : null;
}
function _descBeforeInput(e) {
  const t = e.inputType || '';
  if (t !== 'insertText' && t !== 'insertReplacementText' && t !== 'insertLineBreak') return;

  // Primeira letra maiúscula automática no começo de cada parágrafo/linha.
  // Só age quando o cursor está no comecinho do bloco e a tecla é uma letra minúscula.
  if (t === 'insertText' && e.data && e.data.length === 1 && e.data !== e.data.toUpperCase()) {
    const s = window.getSelection();
    if (s && s.rangeCount && s.isCollapsed && !_emCampoValor()) {
      let bloco = null;
      try { bloco = _blocoLinha(s.anchorNode); } catch (_) {}
      if (bloco && _noInicioDoBloco(s.getRangeAt(0), bloco)) {
        e.preventDefault();
        const r = s.getRangeAt(0);
        const tn = document.createTextNode(e.data.toUpperCase());
        r.insertNode(tn);
        r.setStartAfter(tn); r.collapse(true);
        s.removeAllRanges(); s.addRange(r);
        _salvarDescritivo();
        return;
      }
    }
  }

  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) return;
  const r = sel.getRangeAt(0);
  const b1 = _bloco(r.startContainer), b2 = _bloco(r.endContainer);
  if (!b1 || !b2 || b1 === b2) return;                 // mesma linha → comportamento normal
  if (!_descDoc || !_descDoc.contains(b1) || !_descDoc.contains(b2)) return;

  e.preventDefault();
  r.deleteContents();                                  // apaga SEM fundir os blocos
  const cur = sel.rangeCount ? sel.getRangeAt(0) : r;
  if (t === 'insertText' && e.data) {
    const tn = document.createTextNode(e.data);
    cur.insertNode(tn);
    cur.setStartAfter(tn); cur.collapse(true);
    sel.removeAllRanges(); sel.addRange(cur);
  }
  _descDoc.querySelectorAll('ul').forEach(u => { if (!u.querySelector('li')) u.remove(); });
  _salvarDescritivo();
}

/* Enter dentro de listas: trata a saída da lista sem "puxar" o que vem depois
   (o navegador tende a absorver o subtítulo seguinte como item da lista). */
function _descTecla(e) {
  if (e.key === 'Tab') { _descTab(e); return; }

  // Campo de valor do orçamento (R$ __ / total) é de UMA linha só:
  // Enter ali não cria linha nova (era o que gerava as linhas "fantasma").
  if (e.key === 'Enter' && !e.shiftKey && _emCampoValor()) { e.preventDefault(); return; }

  // Backspace no começo de uma linha: junta com a de cima SEM bagunçar a formatação.
  if (e.key === 'Backspace' && !e.shiftKey) { _descBackspace(e); return; }

  if (e.key !== 'Enter' || e.shiftKey) return;
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  let n = sel.anchorNode;
  if (n && n.nodeType === 3) n = n.parentNode;
  const li = n && n.closest ? n.closest('li') : null;
  const ul = li ? li.closest('ul') : null;
  if (!li || !ul || !_descDoc || !_descDoc.contains(li)) { _enterForaDaLista(e, sel); return; }

  e.preventDefault();
  if (!sel.isCollapsed) sel.deleteFromDocument();   // se havia texto selecionado, limpa

  if (!li.textContent.trim()) {
    // Linha vazia → SAI da lista: cria uma linha em branco (sem tracinho) no lugar,
    // e o que vinha depois continua como lista logo abaixo. Não mexe no subtítulo seguinte.
    const depois = [];
    let s = li.nextElementSibling;
    while (s) { depois.push(s); s = s.nextElementSibling; }
    li.remove();
    const div = document.createElement('div');
    div.appendChild(document.createElement('br'));
    ul.after(div);
    if (depois.length) {
      const ul2 = document.createElement('ul');
      depois.forEach(x => ul2.appendChild(x));
      div.after(ul2);
    }
    if (!ul.querySelector('li')) ul.remove();
    _cursorNoInicio(div);
  } else {
    // Linha com texto → continua a lista: quebra no cursor, criando um novo item
    const r = sel.getRangeAt(0);
    const resto = r.cloneRange();
    resto.setEnd(li, li.childNodes.length);
    const frag = resto.extractContents();
    const novo = document.createElement('li');
    if (frag.textContent.trim()) novo.appendChild(frag);
    else novo.appendChild(document.createElement('br'));
    li.after(novo);
    _cursorNoInicio(novo);
  }
  _salvarDescritivo();
}

function _cursorNoInicio(el) {
  const sel = window.getSelection();
  const r = document.createRange();
  r.setStart(el, 0);
  r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
}

/* ── Enter / Backspace confiáveis (fora das listas) ───────────────
   O navegador, ao juntar/quebrar linhas, embrulha o texto em <span>
   com estilos herdados — é o que "desconfigura" o descritivo. Aqui
   fazemos a quebra/junção movendo os nós na mão, de forma limpa.
   Qualquer situação inesperada cai no comportamento padrão. ───────── */

const _DS_LINHA_SEL = 'li,p,h1,h2,h3,h4,h5,h6,.ds-secao-titulo,.ds-sub-titulo,.ds-item';

/* O cursor está dentro de um campo de valor do orçamento (R$ __ / total)? */
function _emCampoValor() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return false;
  let n = sel.anchorNode;
  if (n && n.nodeType === 3) n = n.parentNode;
  return !!(n && n.closest && n.closest('.ds-editavel'));
}

/* Acha a "linha" (bloco) que contém o cursor, em qualquer região do documento. */
function _blocoLinha(node) {
  let x = (node && node.nodeType === 3) ? node.parentNode : node;
  if (!x || !_descDoc || !_descDoc.contains(x)) return null;
  const linha = x.closest ? x.closest(_DS_LINHA_SEL) : null;
  if (linha && _descDoc.contains(linha)) return linha;
  // linha "solta" (div/texto) cujo pai é o doc ou um contêiner de seção/coluna
  let y = x;
  while (y && y !== _descDoc) {
    const p = y.parentNode;
    if (p === _descDoc) return y;
    if (p && p.classList && (p.classList.contains('ds-secao') || p.classList.contains('ds-subsecao') ||
        p.classList.contains('ds-desc-col') || p.classList.contains('ds-pgto-col'))) return y;
    y = p;
  }
  return null;
}

/* O cursor está no comecinho do bloco (nada de texto antes dele)? */
function _noInicioDoBloco(range, bloco) {
  try {
    const r = document.createRange();
    r.selectNodeContents(bloco);
    r.setEnd(range.startContainer, range.startOffset);
    return r.toString().length === 0;
  } catch (e) { return false; }
}

/* Remove espaços/BR soltos no fim de um elemento (antes de juntar outra linha nele) */
function _removerBrFinal(el) {
  let last = el.lastChild;
  while (last && last.nodeType === 3 && !last.nodeValue.trim()) { const p = last.previousSibling; el.removeChild(last); last = p; }
  if (last && last.nodeType === 1 && last.tagName === 'BR') el.removeChild(last);
}

/* Remove a linha e, em cascata, os invólucros (ul / ds-subsecao / ds-secao) que ficaram vazios */
function _removerLinhaEWrapperVazio(el) {
  let p = el.parentNode;
  if (el.remove) el.remove();
  while (p && p !== _descDoc) {
    const temConteudo = (p.textContent && p.textContent.trim()) || (p.querySelector && p.querySelector('img, li, .ds-item'));
    const ehWrapper = p.tagName === 'UL' || p.tagName === 'OL' ||
      (p.classList && (p.classList.contains('ds-secao') || p.classList.contains('ds-subsecao')));
    if (ehWrapper && !temConteudo) { const pp = p.parentNode; p.remove(); p = pp; } else break;
  }
}

function _focoFimDe(el) {
  const sel = window.getSelection();
  const r = document.createRange();
  r.selectNodeContents(el); r.collapse(false);
  sel.removeAllRanges(); sel.addRange(r);
}

/* Está dentro de uma região estruturada do orçamento (tabela de itens, total,
   condições, ficha, cabeçalho)? Nessas áreas evitamos fusões que quebram o layout. */
function _emRegiaoEstruturada(el) {
  return !!(el && el.closest && el.closest('.ds-bloco-total, .ds-grid-desc, .ds-condicoes, .ds-ficha, .ds-cabecalho'));
}

/* Enter numa linha do item do orçamento → cria uma nova linha de item limpa */
function _enterNoItem(itemAntigo) {
  const novo = document.createElement('div');
  novo.className = 'ds-item';
  const label = document.createElement('span');
  const val = document.createElement('span');
  val.className = 'ds-editavel ds-ev-val';
  val.setAttribute('contenteditable', 'true');
  val.setAttribute('data-placeholder', 'R$ ______');
  novo.appendChild(label);
  novo.appendChild(val);
  itemAntigo.after(novo);
  _cursorNoInicio(label);
  _salvarDescritivo();
}

/* Enter fora de listas: quebra a linha criando um bloco LIMPO (sem estilos herdados).
   Depois de um título, a nova linha é normal. */
function _enterForaDaLista(e, sel) {
  let bloco;
  try { bloco = _blocoLinha(sel.anchorNode); } catch (_) { return; }   // sem bloco → padrão
  if (!bloco) return;
  e.preventDefault();
  try {
    const range = sel.getRangeAt(0);
    if (!sel.isCollapsed) range.deleteContents();

    if (bloco.classList && bloco.classList.contains('ds-item')) { _enterNoItem(bloco); return; }

    // conteúdo que fica DEPOIS do cursor
    const after = range.cloneRange();
    after.setStart(range.endContainer, range.endOffset);
    after.setEnd(bloco, bloco.childNodes.length);
    const frag = after.extractContents();

    const ehCabecalho = /^H[1-6]$/.test(bloco.tagName) ||
      (bloco.classList && (bloco.classList.contains('ds-secao-titulo') || bloco.classList.contains('ds-sub-titulo')));
    let novo;
    if (ehCabecalho) { novo = document.createElement('div'); }   // depois de título → linha normal
    else { novo = bloco.cloneNode(false); novo.removeAttribute('style'); }  // mesma tag/classe, sem estilo colado

    if (frag && (frag.textContent.trim() || (frag.querySelector && frag.querySelector('img')))) novo.appendChild(frag);
    if (!novo.firstChild) novo.appendChild(document.createElement('br'));
    bloco.after(novo);
    if (!bloco.textContent.trim() && !(bloco.querySelector && bloco.querySelector('img')) &&
        !(bloco.querySelector && bloco.querySelector('br'))) {
      bloco.appendChild(document.createElement('br'));
    }
    _cursorNoInicio(novo);
  } catch (err) { /* nunca trava a digitação */ }
  _salvarDescritivo();
}

/* Backspace no começo da linha: junta com a linha de cima mantendo a formatação dela.
   - Linha em branco em cima → some a de cima e ESTA linha fica (título continua título).
   - Item de orçamento vazio → some a linha de item inteira.
   Só junta linhas irmãs (mesmo bloco), para nunca quebrar as seções/colunas. */
function _descBackspace(e) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return;   // há seleção → padrão apaga
  let bloco;
  try { bloco = _blocoLinha(sel.anchorNode); } catch (_) { return; }
  if (!bloco) return;
  const range = sel.getRangeAt(0);
  if (!_noInicioDoBloco(range, bloco)) return;               // não está no começo → apaga 1 caractere

  // Item do orçamento: se a linha está vazia, remove a linha inteira
  if (bloco.classList && bloco.classList.contains('ds-item')) {
    if (bloco.textContent.trim()) return;                    // item com texto → padrão
    let prevIt = bloco.previousElementSibling;
    while (prevIt && prevIt.classList && prevIt.classList.contains('ds-ui')) prevIt = prevIt.previousElementSibling;
    e.preventDefault();
    if (!prevIt) return;                                      // é a 1ª linha → não remove (mantém a estrutura)
    bloco.remove();
    _focoFimDe(prevIt);
    _salvarDescritivo();
    return;
  }

  // Linha anterior (irmã) do mesmo contêiner
  let prev = bloco.previousElementSibling;
  while (prev && prev.classList && prev.classList.contains('ds-ui')) prev = prev.previousElementSibling;
  if (!prev) { if (_emRegiaoEstruturada(bloco)) e.preventDefault(); return; }  // protege títulos/1ª linha do orçamento
  const prevEhContainer = prev.tagName === 'UL' || prev.tagName === 'OL' ||
    (prev.classList && (prev.classList.contains('ds-secao') || prev.classList.contains('ds-subsecao') ||
     prev.classList.contains('ds-grid-desc') || prev.classList.contains('ds-bloco-total') ||
     prev.classList.contains('ds-condicoes') || prev.classList.contains('ds-ficha')));
  if (prevEhContainer) return;                               // não funde linha com bloco estruturado → padrão

  e.preventDefault();
  try {
    const prevVazia  = !prev.textContent.trim()  && !(prev.querySelector  && prev.querySelector('img'));
    const atualVazia = !bloco.textContent.trim() && !(bloco.querySelector && bloco.querySelector('img'));
    if (prevVazia && !atualVazia) {
      // some a linha em branco de cima; ESTA linha sobe mantendo o estilo dela
      _removerLinhaEWrapperVazio(prev);
      _cursorNoInicio(bloco);
    } else {
      _removerBrFinal(prev);
      const ancora = prev.lastChild;
      while (bloco.firstChild) prev.appendChild(bloco.firstChild);
      _removerLinhaEWrapperVazio(bloco);
      const r = document.createRange();
      if (ancora) r.setStartAfter(ancora); else r.setStart(prev, 0);
      r.collapse(true);
      sel.removeAllRanges(); sel.addRange(r);
    }
  } catch (err) { /* nunca trava a digitação */ }
  _salvarDescritivo();
}

/* TAB dentro de lista: vira subitem (bolinha, indentado sob o texto do item de cima).
   Shift+TAB: volta um nível. */
function _descTab(e) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  let n = sel.anchorNode;
  if (n && n.nodeType === 3) n = n.parentNode;
  const li = n && n.closest ? n.closest('li') : null;
  if (!li) return;                       // fora de lista → deixa o Tab normal
  const ul = li.closest('ul');
  if (!ul) return;
  e.preventDefault();
  const saved = sel.getRangeAt(0).cloneRange();   // os nós se movem junto, então o cursor se mantém

  if (e.shiftKey) {
    // volta um nível: só funciona se este item estiver dentro de um subnível
    const paiLi = ul.parentElement && ul.parentElement.tagName === 'LI' ? ul.parentElement : null;
    if (paiLi) {
      paiLi.after(li);
      if (!ul.querySelector('li')) ul.remove();
    }
  } else {
    // vira subitem do item imediatamente acima
    const prev = li.previousElementSibling;
    if (prev && prev.tagName === 'LI') {
      let sub = prev.querySelector(':scope > ul');
      if (!sub) { sub = document.createElement('ul'); prev.appendChild(sub); }
      sub.appendChild(li);
    }
  }

  sel.removeAllRanges();
  sel.addRange(saved);
  _salvarDescritivo();
}

/* ── FORMATAR A LINHA no estilo do documento (1 clique) ─────── */
function aplicarEstiloDesc(tipo) {
  const doc = _editavelAtivo();
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) { toast('Clique na linha que quer formatar.', 'erro'); return; }

  // Sobe do cursor até o "bloco/linha" (filho direto do doc, de uma seção, ou um item de lista)
  let node = sel.anchorNode;
  if (node && node.nodeType === 3) node = node.parentNode;   // texto → elemento
  let blk = node;
  while (blk && blk !== doc) {
    const p = blk.parentNode;
    if (!p || p === doc) break;
    if (p.classList && (p.classList.contains('ds-secao') || p.classList.contains('ds-subsecao'))) break;
    if (blk.tagName === 'LI') break;
    blk = p;
  }
  if (!blk || blk === doc) { toast('Clique dentro de uma linha do documento.', 'erro'); return; }

  const texto = blk.textContent.trim();
  if (!texto) { toast('A linha está vazia.', 'erro'); return; }

  // Monta o novo elemento no estilo escolhido
  let novo;
  if (tipo === 'secao') {
    novo = document.createElement('div'); novo.className = 'ds-secao-titulo'; novo.textContent = texto;
  } else if (tipo === 'sub') {
    novo = document.createElement('div'); novo.className = 'ds-sub-titulo'; novo.textContent = texto;
  } else if (tipo === 'item') {
    novo = document.createElement('ul');
    const li = document.createElement('li'); li.textContent = texto; novo.appendChild(li);
  } else { // normal
    novo = document.createElement('div'); novo.textContent = texto;
  }

  // Substitui a linha antiga pela nova, tratando o caso de item de lista
  if (blk.tagName === 'LI' && tipo !== 'item') {
    const ul = blk.closest('ul');
    if (ul) {
      // guarda os itens que vinham DEPOIS desta linha, para não perderem o lugar
      const depois = [];
      let sib = blk.nextElementSibling;
      while (sib) { depois.push(sib); sib = sib.nextElementSibling; }
      blk.remove();
      ul.after(novo);                       // a nova linha entra exatamente na posição da antiga
      if (depois.length) {                  // o restante da lista continua logo abaixo
        const ul2 = document.createElement('ul');
        depois.forEach(li => ul2.appendChild(li));
        novo.after(ul2);
      }
      if (!ul.querySelector('li')) ul.remove();   // remove a lista de cima se ficou vazia
    } else {
      blk.replaceWith(novo);
    }
  } else if (blk.tagName === 'LI' && tipo === 'item') {
    blk.textContent = texto;   // já é item, nada a trocar
    novo = blk;
  } else {
    blk.replaceWith(novo);
  }

  _salvarEditavel(doc);
  toast('Formatação aplicada ✓');
}

/* HTML do descritivo sem os controles temporários (alça e botão de excluir) */
function _htmlDescritivoLimpo() {
  const clone = _descDoc.cloneNode(true);
  clone.querySelectorAll('.ds-ui').forEach(el => el.remove());
  clone.querySelectorAll('.ds-img-sel').forEach(el => el.classList.remove('ds-img-sel'));
  _removerGrifoBranco(clone);
  return clone.innerHTML;
}

/* Remove "grifo branco" (background-color branco) — nunca é intencional e vira
   marca branca no PDF depois que passamos a imprimir os fundos. */
function _removerGrifoBranco(raiz) {
  raiz.querySelectorAll('[style]').forEach(el => {
    const bg = (el.style.backgroundColor || '').replace(/\s/g, '').toLowerCase();
    if (bg === 'rgb(255,255,255)' || bg === '#fff' || bg === '#ffffff' || bg === 'white') {
      el.style.backgroundColor = '';
      if (!el.getAttribute('style')) el.removeAttribute('style');
    }
  });
}

/* Guarda no aparelho, sem quebrar se estourar o limite (imagens pesam) */
function _guardarLocal(chave, html) {
  try { localStorage.setItem(chave, html); }
  catch (e) { /* limite do navegador atingido — a nuvem continua salvando */ }
}

/* Salva local (na hora) + nuvem (com pequeno atraso) */
function _salvarDescritivo() {
  if (!_descDoc) return;
  const html = _htmlDescritivoLimpo();
  _guardarLocal(_descChave, html);
  clearTimeout(_descTimer);
  _descTimer = setTimeout(() => salvarDescritivoNuvem(html), 1000);
}

/* ── COLAR IMAGEM (Ctrl+V) ─────────────────────────────────── */
function _colarNoDescritivo(e) {
  const dt = e.clipboardData;
  if (!dt) return;

  // 1) Imagem copiada como arquivo (print, foto, arquivo) → envia pro armazenamento
  const itens = dt.items || [];
  for (let i = 0; i < itens.length; i++) {
    if (itens[i].type && itens[i].type.indexOf('image') === 0) {
      e.preventDefault();
      const file = itens[i].getAsFile();
      _redimensionarBlob(file, 900, 0.72).then(async (blob) => {
        try {
          const url = await _uploadImagem(blob);
          _inserirImagemNoDoc(url);
          _salvarDescritivo();
        } catch (err) {
          console.error('upload imagem', err);
          toast('Não foi possível enviar a imagem. Tente novamente.', 'erro');
        }
      });
      return;
    }
  }

  // 1b) Alguns tablets trazem a imagem em dt.files (e não em dt.items)
  const arqs = dt.files || [];
  for (let i = 0; i < arqs.length; i++) {
    if (arqs[i].type && arqs[i].type.indexOf('image') === 0) {
      e.preventDefault();
      _redimensionarBlob(arqs[i], 900, 0.72).then(async (blob) => {
        try { const url = await _uploadImagem(blob); _inserirImagemNoDoc(url); _salvarDescritivo(); }
        catch (err) { toast('Não foi possível enviar a imagem. Tente novamente.', 'erro'); }
      });
      return;
    }
  }

  // 2) Conteúdo com HTML (texto formatado, listas, subtítulos, ou imagem da web)
  const html = dt.getData ? dt.getData('text/html') : '';
  if (html) {
    const temImg   = /<img[^>]+src=/i.test(html);
    const temBloco = /<(ul|ol|li|div|p|h[1-4])/i.test(html);
    if (temImg && !temBloco) {                 // imagem copiada de uma página → trata como imagem
      const m = html.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (m && m[1]) { e.preventDefault(); _imagemDeUrl(m[1]); return; }
    }
    e.preventDefault();
    _colarBlocos(html);                        // cola preservando a formatação original (sem negrito extra)
    return;
  }
  // Rede de segurança (tablet): se o navegador colar uma <img> crua (gigante, sem alças),
  // conserta logo depois transformando no formato certo (260px + alças).
  setTimeout(_normalizarImagensColadas, 60);
}

/* Cola HTML preservando a formatação ORIGINAL de cada linha.
   Desembrulha os envelopes de estilo (ex.: <b> que o navegador põe em volta de tudo,
   deixando o texto colado todo em negrito) e insere os blocos no nível de bloco. */
function _colarBlocos(html) {
  if (!_descDoc) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  tmp.querySelectorAll('meta, style, title, .ds-ui').forEach(el => el.remove());

  // desembrulha wrappers de estilo (b/strong/span/font/div-sem-classe) que envolvem BLOCOS
  let g = 0;
  while (tmp.children.length === 1 && g++ < 6) {
    const only = tmp.children[0];
    const tag = (only.tagName || '').toLowerCase();
    const ehWrapper = ['b', 'strong', 'span', 'font', 'i', 'u', 'em'].indexOf(tag) >= 0 ||
                      (tag === 'div' && !only.getAttribute('class'));
    if (ehWrapper && only.querySelector('ul, ol, li, p, .ds-sub-titulo, .ds-secao-titulo')) {
      while (only.firstChild) tmp.insertBefore(only.firstChild, only);
      only.remove();
    } else break;
  }

  const nos = Array.from(tmp.childNodes);
  const temBloco = nos.some(n => n.nodeType === 1 && /^(UL|OL|LI|DIV|P|H1|H2|H3|H4)$/.test(n.tagName));

  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) {
    nos.forEach(n => _descDoc.appendChild(n));
    _salvarDescritivo();
    return;
  }
  const range = sel.getRangeAt(0);
  if (!range.collapsed) range.deleteContents();

  // conteúdo só de texto/inline → insere no cursor, mantendo a formatação da seleção
  if (!temBloco) {
    const frag = document.createDocumentFragment();
    nos.forEach(n => frag.appendChild(n));
    range.insertNode(frag);
    range.collapse(false);
    sel.removeAllRanges(); sel.addRange(range);
    _salvarDescritivo();
    return;
  }

  // conteúdo em blocos → insere no nível de bloco, dividindo a linha atual no cursor
  let bloco = _bloco(range.startContainer);
  if (!bloco || bloco === _descDoc) {
    const frag = document.createDocumentFragment();
    nos.forEach(n => frag.appendChild(n));
    range.insertNode(frag);
    _salvarDescritivo();
    return;
  }
  const pai = bloco.parentNode;
  const ref = bloco.nextSibling;
  const after = range.cloneRange();
  after.setEnd(bloco, bloco.childNodes.length);
  const restoFrag = after.extractContents();

  nos.forEach(n => pai.insertBefore(n, ref));

  const temResto = (restoFrag.textContent || '').trim() ||
                   (restoFrag.querySelector && restoFrag.querySelector('img, ul, ol'));
  let restoBloco = null;
  if (temResto) {
    restoBloco = bloco.cloneNode(false);   // mesma tag e classe da linha (mantém subtítulo/etc.)
    restoBloco.appendChild(restoFrag);
    pai.insertBefore(restoBloco, ref);
  }
  if (!(bloco.textContent || '').trim() && !bloco.querySelector('img, ul, ol')) bloco.remove();

  if (restoBloco) { try { _cursorNoInicio(restoBloco); } catch (e) {} }
  _salvarDescritivo();
}

/* Converte qualquer <img> "crua" (colada pelo navegador, fora do wrap) no formato
   padrão: envia pro armazenamento e embrulha em .ds-img-wrap de 260px com alças. */
async function _normalizarImagensColadas() {
  if (!_descDoc) return;
  const soltas = Array.from(_descDoc.querySelectorAll('img')).filter(im => !im.classList.contains('ds-img'));
  if (!soltas.length) return;
  let ultimo = null;
  for (const im of soltas) {
    const src = im.currentSrc || im.src || '';
    try {
      let url = src;
      if (src.indexOf('data:') === 0 || src.indexOf('blob:') === 0) {
        const blob = await fetch(src).then(r => r.blob());
        const menor = await _redimensionarBlob(blob, 900, 0.72);
        url = await _uploadImagem(menor);
      }
      const wrap = document.createElement('span');
      wrap.className = 'ds-img-wrap';
      wrap.setAttribute('contenteditable', 'false');
      wrap.style.left = '32px'; wrap.style.top = '32px'; wrap.style.width = '260px';
      const novo = document.createElement('img');
      novo.className = 'ds-img'; novo.src = url;
      wrap.appendChild(novo);
      im.replaceWith(wrap);
      ultimo = wrap;
    } catch (e) { im.remove(); }
  }
  if (ultimo) _selecionarImagem(ultimo);   // já mostra as alças
  _salvarDescritivo();
}

/* Botão "Adicionar imagem" (ideal no tablet: abre galeria/câmera) */
function _abrirSeletorImagem() {
  const inp = document.getElementById('desc-file-input');
  if (inp) inp.click();
}
function _adicionarImagemArquivo(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  _redimensionarBlob(file, 900, 0.72).then(async (blob) => {
    try { const url = await _uploadImagem(blob); _inserirImagemNoDoc(url); _salvarDescritivo(); }
    catch (e) { toast('Não foi possível adicionar a imagem.', 'erro'); }
  });
  input.value = '';
}

/* Imagem vinda de URL. data: → envia pro armazenamento; http → usa o link direto (leve). */
function _imagemDeUrl(url) {
  if (url.indexOf('data:') === 0) {
    fetch(url).then(r => r.blob()).then(async (blob) => {
      try { const u = await _uploadImagem(blob); _inserirImagemNoDoc(u); }
      catch (e) { _inserirImagemNoDoc(url); }
      _salvarDescritivo();
    }).catch(() => { _inserirImagemNoDoc(url); _salvarDescritivo(); });
  } else {
    _inserirImagemNoDoc(url);
    _salvarDescritivo();
  }
}

/* Redimensiona o arquivo e devolve um Blob JPEG (para enviar ao armazenamento) */
function _redimensionarBlob(file, maxLarg, qualidade) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > maxLarg) { h = Math.round(h * maxLarg / w); w = maxLarg; }
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        c.toBlob((b) => resolve(b), 'image/jpeg', qualidade);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* Envia o blob para o armazenamento (bucket "descritivos") e devolve a URL pública.
   Preserva PNG (fundo transparente); os demais vão como JPEG. */
async function _uploadImagem(blob) {
  const png = blob && blob.type === 'image/png';
  const ext = png ? '.png' : '.jpg';
  const nome = (eventoAtual ? eventoAtual.id : 'geral') + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + ext;
  const { error } = await sb.storage.from('descritivos').upload(nome, blob, { contentType: png ? 'image/png' : 'image/jpeg', upsert: true });
  if (error) throw error;
  return sb.storage.from('descritivos').getPublicUrl(nome).data.publicUrl;
}

/* ── REMOVER FUNDO DAS IMAGENS (roda no navegador, grátis) ──────────
   Usa a biblioteca @imgly/background-removal carregada sob demanda de um CDN.
   Na 1ª vez baixa um modelo (alguns MB) e guarda em cache no navegador. ── */
let _bgRemModulo = null;
async function _carregarRemovedorFundo() {
  if (_bgRemModulo) return _bgRemModulo;
  const mod = await import('https://cdn.jsdelivr.net/npm/@imgly/background-removal/+esm');
  _bgRemModulo = mod.removeBackground ? mod : (mod.default || mod);
  return _bgRemModulo;
}

async function removerFundoSelecionadas() {
  if (!_imgSel || !_imgSel.length) { toast('Selecione uma imagem primeiro (clique nela).', 'erro'); return; }
  const wraps = _imgSel.slice();
  let removeBackground;
  toast('Preparando… na 1ª vez baixa um modelo, pode levar um tempinho.');
  try {
    const mod = await _carregarRemovedorFundo();
    removeBackground = mod.removeBackground;
    if (!removeBackground) throw new Error('sem removeBackground');
  } catch (e) {
    console.error('bg-removal load', e);
    toast('Não consegui carregar o removedor de fundo. Verifique a internet e tente de novo.', 'erro');
    return;
  }

  for (let i = 0; i < wraps.length; i++) {
    const img = wraps[i].querySelector('img.ds-img');
    if (!img) continue;
    try {
      toast('Removendo fundo ' + (i + 1) + '/' + wraps.length + '… (aguarde)');
      const original = img.src;
      const origem = await fetch(img.src).then(r => r.blob());
      const semFundo = await removeBackground(origem);   // Blob PNG transparente
      const url = await _uploadImagem(semFundo);
      if (url) { img.dataset.origBg = original; img.src = url; }   // guarda o original p/ desfazer
    } catch (e) {
      console.error('bg-removal', e);
      toast('Falha ao remover o fundo de uma imagem.', 'erro');
    }
  }
  _salvarDescritivo();
  toast('Fundo removido ✓');
}

/* Desfaz a remoção de fundo: volta a imagem original guardada em data-orig-bg */
function restaurarFundoSelecionadas() {
  if (!_imgSel || !_imgSel.length) { toast('Selecione a imagem primeiro (clique nela).', 'erro'); return; }
  let n = 0;
  _imgSel.forEach(w => {
    const img = w.querySelector('img.ds-img');
    if (img && img.dataset.origBg) { img.src = img.dataset.origBg; delete img.dataset.origBg; n++; }
  });
  if (n) { _salvarDescritivo(); toast('Fundo restaurado ✓'); }
  else toast('Essa imagem não teve o fundo removido por aqui.', 'erro');
}

/* ── DUPLICAR (cópia exata, no mesmo descritivo, deslocada um pouco) ── */
function duplicarSelecionadas() {
  if (!_imgSel || !_imgSel.length) { toast('Selecione uma imagem primeiro.', 'erro'); return; }
  if (!_descDoc) return;
  const novos = [];
  _imgSel.forEach(w => {
    const c = w.cloneNode(true);
    c.querySelectorAll('.ds-ui').forEach(el => el.remove());
    c.classList.remove('ds-img-sel', 'ds-img-ref');
    c.style.left = ((parseFloat(w.style.left) || 0) + 24) + 'px';
    c.style.top = ((parseFloat(w.style.top) || 0) + 24) + 'px';
    _descDoc.appendChild(c);
    novos.push(c);
  });
  _desselecionarImagem();
  _imgSel = novos;
  novos.forEach(n => n.classList.add('ds-img-sel'));
  _atualizarHandles();
  _salvarDescritivo();
  toast('Imagem duplicada ✓ — arraste para o lugar');
}

/* ── COPIAR a imagem selecionada para a área de transferência do sistema
   (para colar aqui com Ctrl+V ou em outro aplicativo) ── */
async function _copiarImagemSelecionada() {
  if (!_imgSel || !_imgSel.length) return;
  const img = _imgSel[0].querySelector('img.ds-img');
  if (!img) return;
  try {
    if (!navigator.clipboard || !window.ClipboardItem) throw new Error('sem clipboard');
    const blob = await _imgParaPngBlob(img);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Imagem copiada ✓ — Ctrl+V para colar aqui ou em outro app');
  } catch (e) {
    console.error('copiar imagem', e);
    toast('Não consegui copiar. Use o botão "Duplicar" para repetir a imagem.', 'erro');
  }
}
function _imgParaPngBlob(img) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      const c = document.createElement('canvas');
      c.width = im.naturalWidth; c.height = im.naturalHeight;
      c.getContext('2d').drawImage(im, 0, 0);
      c.toBlob(b => b ? resolve(b) : reject(new Error('toBlob')), 'image/png');
    };
    im.onerror = reject;
    im.src = img.src + (img.src.indexOf('?') < 0 ? '?cb=1' : '&cb=1');
  });
}

/* Atalhos de teclado das imagens: Ctrl+C copia, Ctrl+D duplica */
function _initAtalhosImg() {
  if (document._descImgKeys) return;
  document._descImgKeys = true;
  document.addEventListener('keydown', (e) => {
    const pag = document.getElementById('pag-descritivo');
    if (!pag || !pag.classList.contains('active')) return;
    const ae = document.activeElement;
    if (ae && ae.id === 'desc-notas-txt') return;
    if (!(e.ctrlKey || e.metaKey) || !_imgSel || !_imgSel.length) return;
    const k = (e.key || '').toLowerCase();
    if (k === 'c') { e.preventDefault(); _copiarImagemSelecionada(); }
    else if (k === 'd') { e.preventDefault(); duplicarSelecionadas(); }
  });
}

/* Reduz a imagem (max largura) e comprime, para não pesar no banco */
function _redimensionarImagem(file, maxLarg, qualidade) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > maxLarg) { h = Math.round(h * maxLarg / w); w = maxLarg; }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', qualidade));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* Cria a imagem flutuante (posição livre por cima do texto) */
function _inserirImagemNoDoc(dataUrl) {
  const wrap = document.createElement('span');
  wrap.className = 'ds-img-wrap';
  wrap.setAttribute('contenteditable', 'false');
  wrap.style.left  = '32px';
  wrap.style.top   = '32px';
  wrap.style.width = '260px';
  const img = document.createElement('img');
  img.className = 'ds-img';
  img.src = dataUrl;
  wrap.appendChild(img);
  _descDoc.appendChild(wrap);
  _selecionarImagem(wrap);
}

/* ── COMPACTAR todas as imagens do descritivo (1 clique) ───── */
async function compactarImagensDescritivo() {
  if (!_descDoc) return;
  const imgs = Array.from(_descDoc.querySelectorAll('img.ds-img'));
  if (!imgs.length) { toast('Não há imagens para compactar.'); return; }
  toast('Compactando ' + imgs.length + ' imagem(ns)...');
  for (const img of imgs) {
    try { img.src = await _recompactarSrc(img.src, 640, 0.5); } catch (e) { /* ignora a que falhar */ }
  }
  _salvarDescritivo();
  toast('Imagens compactadas ✓');
}

function _recompactarSrc(src, maxLarg, qualidade) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => {
      try {
        let w = im.width, h = im.height;
        if (w > maxLarg) { h = Math.round(h * maxLarg / w); w = maxLarg; }
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(im, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', qualidade));
      } catch (e) { reject(e); }
    };
    im.onerror = reject;
    im.src = src;
  });
}

/* ── SELEÇÃO (uma ou várias) ───────────────────────────────── */
function _desselecionarImagem() {
  _imgSel.forEach(w => {
    w.classList.remove('ds-img-sel');
    w.querySelectorAll('.ds-ui').forEach(el => el.remove());
  });
  _imgSel = [];
}

/* Controles (×, trazer pra frente, alças de redimensionar dos 2 lados)
   só quando há exatamente 1 imagem selecionada */
function _atualizarHandles() {
  _imgSel.forEach(w => w.querySelectorAll('.ds-ui').forEach(el => el.remove()));
  if (_imgSel.length === 1) {
    const w = _imgSel[0];
    const mk = (cls, txt, tit) => {
      const s = document.createElement('span');
      s.className = cls + ' ds-ui';
      if (txt) s.textContent = txt;
      if (tit) s.title = tit;
      w.appendChild(s);
    };
    mk('ds-img-del', '×', 'Remover');
    mk('ds-img-front', '⬆', 'Trazer para frente');
    mk('ds-img-handle', '', 'Redimensionar');          // canto direito
    mk('ds-img-handle-esq', '', 'Redimensionar');       // canto esquerdo
  } else if (_imgSel.length > 1) {
    // várias selecionadas: alças dos dois lados em cada uma, para redimensionar todas juntas
    _imgSel.forEach(w => {
      const alcaD = document.createElement('span');
      alcaD.className = 'ds-img-handle ds-ui';
      alcaD.title = 'Redimensionar todas juntas';
      const alcaE = document.createElement('span');
      alcaE.className = 'ds-img-handle-esq ds-ui';
      alcaE.title = 'Redimensionar todas juntas';
      w.appendChild(alcaD);
      w.appendChild(alcaE);
    });
  }
}

function _selecionarImagem(wrap, adicionar) {
  if (adicionar) {
    const i = _imgSel.indexOf(wrap);
    if (i >= 0) { _imgSel.splice(i, 1); wrap.classList.remove('ds-img-sel'); }
    else { _imgSel.push(wrap); wrap.classList.add('ds-img-sel'); }
  } else {
    _desselecionarImagem();
    _imgSel = [wrap];
    wrap.classList.add('ds-img-sel');
  }
  _atualizarHandles();
}

/* Botão "Selecionar várias" (bom para toque) */
function toggleMultiSel(btn) {
  _multiSel = !_multiSel;
  if (btn) btn.classList.toggle('ativo', _multiSel);
  toast(_multiSel ? 'Modo várias: toque nas imagens para somar à seleção.' : 'Modo várias desligado.');
}

/* ── CLIQUE: excluir (×), trazer pra frente (⬆) ou desmarcar ─ */
function _descClick(e) {
  const cls = e.target.classList;
  if (cls && cls.contains('ds-img-del')) {
    const w = e.target.closest('.ds-img-wrap');
    if (w) { const i = _imgSel.indexOf(w); if (i >= 0) _imgSel.splice(i, 1); w.remove(); _salvarDescritivo(); }
    return;
  }
  if (cls && cls.contains('ds-img-front')) {
    const w = e.target.closest('.ds-img-wrap');
    if (w) { _trazerPraFrente(w); _salvarDescritivo(); toast('Imagem trazida para frente ✓'); }
    return;
  }
  const wrap = e.target.closest ? e.target.closest('.ds-img-wrap') : null;
  if (!wrap) _desselecionarImagem();
}

/* Coloca a imagem na frente das outras (maior z-index) */
function _trazerPraFrente(wrap) {
  let max = 5;
  _descDoc.querySelectorAll('.ds-img-wrap').forEach(w => {
    if (w === wrap) return;
    const z = parseInt(w.style.zIndex) || 5;
    if (z > max) max = z;
  });
  wrap.style.zIndex = max + 1;
}

/* ── ARRASTAR (grupo) e REDIMENSIONAR — mouse e toque ──────── */
function _descPointerDown(e) {
  const wrap = e.target.closest ? e.target.closest('.ds-img-wrap') : null;
  if (!wrap) return;
  const cls = e.target.classList;
  if (cls.contains('ds-img-del') || cls.contains('ds-img-front')) return;   // esses são clique
  e.preventDefault();
  const resizeDir = cls.contains('ds-img-handle');
  const resizeEsq = cls.contains('ds-img-handle-esq');
  const adicionar = e.ctrlKey || e.metaKey || e.shiftKey || _multiSel;

  if (adicionar && !resizeDir && !resizeEsq) {   // só alterna a seleção, sem arrastar
    _selecionarImagem(wrap, true);
    return;
  }
  if (resizeDir || resizeEsq) {
    const emGrupo = _imgSel.length > 1 && _imgSel.indexOf(wrap) >= 0;
    if (!emGrupo) _selecionarImagem(wrap, false);
    _arrasto = {
      tipo: 'resize', lado: resizeEsq ? 'esq' : 'dir', wrap,
      x0: e.clientX, y0: e.clientY,
      left0: parseFloat(wrap.style.left) || 0,
      w0: wrap.offsetWidth,                     // largura REAL em px (corrige o bug de %)
      h0: wrap.offsetHeight,                    // altura REAL, para trabalhar por altura
      grupo: emGrupo ? _imgSel.map(w => ({ w, aspect: w.offsetWidth / (w.offsetHeight || 1) })) : null,
    };
  } else {
    if (_imgSel.indexOf(wrap) < 0) _selecionarImagem(wrap, false);   // clicou numa não-selecionada
    const itens = _imgSel.map(w => ({ w, left0: parseFloat(w.style.left) || 0, top0: parseFloat(w.style.top) || 0 }));
    _arrasto = { tipo: 'mover', primary: wrap, x0: e.clientX, y0: e.clientY, itens };
  }
  document.addEventListener('pointermove', _descPointerMove);
  document.addEventListener('pointerup', _descPointerUp);
}

function _descPointerMove(e) {
  if (!_arrasto) return;
  const dx = e.clientX - _arrasto.x0;
  const dy = e.clientY - _arrasto.y0;
  _limparGuias();

  if (_arrasto.tipo === 'mover') {
    const prim = _arrasto.itens.find(it => it.w === _arrasto.primary) || _arrasto.itens[0];
    const propLeft = prim.left0 + dx, propTop = prim.top0 + dy;
    const s = _snapMover(_arrasto.primary, propLeft, propTop);
    const ajDx = s.left - prim.left0, ajDy = s.top - prim.top0;
    _arrasto.itens.forEach(it => {
      it.w.style.left = (it.left0 + ajDx) + 'px';
      it.w.style.top  = (it.top0 + ajDy) + 'px';
    });
    if (s.guiaX != null) _guiaV(s.guiaX);
    if (s.guiaY != null) _guiaH(s.guiaY);
  } else {
    const esq = _arrasto.lado === 'esq';
    const aspect = _arrasto.w0 / (_arrasto.h0 || 1);       // largura ÷ altura (constante)
    let propW = Math.max(40, esq ? (_arrasto.w0 - dx) : (_arrasto.w0 + dx));
    let propH = propW / aspect;                            // altura correspondente

    // imã: igualar a ALTURA de uma foto vizinha
    const excluir = _arrasto.grupo ? _arrasto.grupo.map(g => g.w) : [_arrasto.wrap];
    let mH = null;
    _outrasImgs(excluir).forEach(o => {
      const d = o.alt - propH;
      if (Math.abs(d) <= _SNAPH && (!mH || Math.abs(d) < Math.abs(mH.d))) mH = { d, h: o.alt, el: o.el };
    });
    if (mH) { propH = mH.h; propW = propH * aspect; mH.el.classList.add('ds-img-ref'); }

    if (_arrasto.grupo) {
      // várias → todas ficam com a MESMA ALTURA (cada uma acha sua largura pelo próprio aspecto)
      _arrasto.grupo.forEach(g => {
        g.w.style.width = (propH * g.aspect) + 'px';
        if (mH) g.w.classList.add('ds-img-ref');
      });
      _labelResize(_arrasto.wrap, propH, !!mH);
    } else {
      const wrap = _arrasto.wrap;
      if (esq) wrap.style.left = (_arrasto.left0 + _arrasto.w0 - propW) + 'px';   // fixa a borda direita
      wrap.style.width = propW + 'px';
      if (mH) wrap.classList.add('ds-img-ref');
      _labelResize(wrap, propH, !!mH);
    }
  }
}

function _descPointerUp() {
  _limparGuias();
  if (_arrasto) { _arrasto = null; _salvarDescritivo(); }
  document.removeEventListener('pointermove', _descPointerMove);
  document.removeEventListener('pointerup', _descPointerUp);
}

/* ── LINHAS-GUIA / SNAP (alinhar com as imagens vizinhas) ──── */
function _outrasImgs(excluir) {
  const arr = [];
  _descDoc.querySelectorAll('.ds-img-wrap').forEach(w => {
    if (excluir && excluir.indexOf(w) >= 0) return;
    const left = parseFloat(w.style.left) || 0, top = parseFloat(w.style.top) || 0;
    const ww = w.offsetWidth, hh = w.offsetHeight;
    arr.push({ el: w, larg: ww, alt: hh, left, top, right: left + ww, cx: left + ww / 2, bottom: top + hh, cy: top + hh / 2 });
  });
  return arr;
}
function _linhasV(exclWrap) {
  const v = [];
  _outrasImgs([exclWrap]).forEach(o => { v.push(o.left, o.cx, o.right); });
  return v;
}
function _snapMover(prim, propLeft, propTop) {
  const w = prim.offsetWidth, h = prim.offsetHeight;
  const outras = _outrasImgs(_arrasto.itens.map(it => it.w));
  const alvoV = [propLeft, propLeft + w / 2, propLeft + w];
  const alvoH = [propTop, propTop + h / 2, propTop + h];
  let mV = null, mH = null;
  outras.forEach(o => {
    [o.left, o.cx, o.right].forEach(lv => alvoV.forEach(av => {
      const d = lv - av;
      if (Math.abs(d) <= _SNAP && (!mV || Math.abs(d) < Math.abs(mV.d))) mV = { d, linha: lv };
    }));
    [o.top, o.cy, o.bottom].forEach(lh => alvoH.forEach(ah => {
      const d = lh - ah;
      if (Math.abs(d) <= _SNAP && (!mH || Math.abs(d) < Math.abs(mH.d))) mH = { d, linha: lh };
    }));
  });
  return {
    left: mV ? propLeft + mV.d : propLeft,
    top:  mH ? propTop + mH.d : propTop,
    guiaX: mV ? mV.linha : null,
    guiaY: mH ? mH.linha : null,
  };
}
function _limparGuias() {
  _guias.forEach(g => g.remove()); _guias = [];
  if (_descDoc) _descDoc.querySelectorAll('.ds-img-ref').forEach(el => el.classList.remove('ds-img-ref'));
}
function _guiaV(x) {
  const g = document.createElement('div');
  g.className = 'ds-guia ds-ui';
  g.style.cssText = 'position:absolute;left:' + x + 'px;top:0;height:' + _descDoc.scrollHeight + 'px;border-left:1px dashed #c9847a;z-index:20;pointer-events:none;';
  _descDoc.appendChild(g); _guias.push(g);
}
function _guiaH(y) {
  const g = document.createElement('div');
  g.className = 'ds-guia ds-ui';
  g.style.cssText = 'position:absolute;top:' + y + 'px;left:0;width:' + _descDoc.scrollWidth + 'px;border-top:1px dashed #c9847a;z-index:20;pointer-events:none;';
  _descDoc.appendChild(g); _guias.push(g);
}

/* Rótulo com a altura enquanto redimensiona (ajuda a igualar a foto vizinha) */
function _labelResize(wrap, altura, casou) {
  const g = document.createElement('div');
  g.className = 'ds-guia ds-ui';
  const left = parseFloat(wrap.style.left) || 0;
  const top = parseFloat(wrap.style.top) || 0;
  g.style.cssText = 'position:absolute;left:' + left + 'px;top:' + Math.max(0, top - 24) + 'px;' +
    'background:' + (casou ? '#3d5a47' : '#c9847a') + ';color:#fff;font-size:11px;padding:2px 8px;' +
    'border-radius:6px;z-index:25;pointer-events:none;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.25);';
  g.textContent = 'altura ' + Math.round(altura) + 'px' + (casou ? ' · igual à vizinha ✓' : '');
  _descDoc.appendChild(g);
  _guias.push(g);
}

/* Salva o descritivo na nuvem (banco) — assim aparece em qualquer aparelho */
async function salvarDescritivoNuvem(html, silencioso) {
  if (!eventoAtual) return;
  const { error } = await sb
    .from('events')
    .update({ descritivo_html: html })
    .eq('id', eventoAtual.id);
  if (!error) {
    eventoAtual.descritivo_html = html;
    if (!silencioso) toast('Descritivo salvo na nuvem ✓');
  } else {
    console.error('Erro ao salvar descritivo:', error);
    if (!silencioso) {
      const pesado = html && html.length > 3800000;
      toast(pesado
        ? 'Não salvou: descritivo muito pesado (imagens grandes/demais). Remova ou reduza imagens.'
        : 'Erro ao salvar o descritivo na nuvem.', 'erro');
    }
  }
}

function imprimirDescritivo()          { _imprimirDescritivo(false); }
function imprimirDescritivoComNotas()  { _imprimirDescritivo(true); }

function _imprimirDescritivo(comNotas) {
  _desselecionarImagem();
  const doc  = document.getElementById('descritivo-doc');
  const nome = (eventoAtual && eventoAtual.nomes) ? eventoAtual.nomes : 'Descritivo';
  const largura  = doc.offsetWidth;                 // mesma largura da edição
  const conteudo = _htmlDescritivoLimpo();           // sem alças/botões temporários

  // Anotações particulares (só na versão "para mim")
  let flexIni = '', flexFim = '', notasCss = '', pageCss = '', wrapStyle = 'width:' + largura + 'px';
  if (comNotas) {
    const NOTAS_W = 200, GAP = 16, PAD = 12, MARGIN = 8;
    const usavel  = Math.round((297 - MARGIN * 2) * 3.78);        // largura util A4 paisagem (~1062px)
    const zoom    = Math.min(1, (usavel - NOTAS_W - GAP - PAD * 2) / largura);
    wrapStyle += ';zoom:' + zoom.toFixed(3);                      // encolhe o descritivo so se precisar (imagens vao junto)
    const el = document.getElementById('desc-notas-txt');
    const n  = el ? ((typeof _notasHtmlLimpo === 'function') ? _notasHtmlLimpo(el) : el.innerHTML) : '';
    const soTexto = (n || '').replace(/<[^>]*>/g, '').replace(/[\s ]/g, '');
    const corpoNotas = soTexto ? n : '<em style="color:#bbb">(sem anotações)</em>';
    const aside = '<aside class="ds-print-notas"><div class="ds-print-notas-tit">📝 Anotações particulares</div>' +
                  '<div class="ds-print-notas-corpo">' + corpoNotas + '</div></aside>';
    flexIni = '<div class="ds-print-flex">';
    flexFim = aside + '</div>';
    notasCss = ' .ds-print-flex{display:flex;align-items:flex-start;justify-content:flex-start;gap:' + GAP + 'px;padding:' + PAD + 'px;}' +
               ' .ds-print-flex .ds-print-wrap{margin:0;flex:0 0 auto;}' +   /* NÃO encolhe: imagens ficam no lugar */
               ' .ds-print-notas{flex:0 0 ' + NOTAS_W + 'px;border-left:2px solid var(--rosa);padding-left:16px;font-size:12px;color:#2c2c2c;}' +
               ' .ds-print-notas-tit{font-size:11px;font-weight:600;color:var(--verde);text-transform:uppercase;letter-spacing:.08em;margin-bottom:8px;}' +
               ' .ds-print-notas-corpo{line-height:1.6;word-break:break-word;}' +
               ' .ds-print-notas-corpo img{max-width:100%!important;height:auto!important;display:block;margin:6px 0;}' +
               ' .ds-print-notas-corpo .ds-img-wrap{position:static!important;display:block;width:auto!important;left:auto!important;top:auto!important;}';
    pageCss = '@page{size:A4 landscape;margin:' + MARGIN + 'mm;}';
  }

  const cssImg =
    ' body{padding:0;}' +
    ' .ds-print-wrap{position:relative;box-sizing:border-box;margin:0 auto;padding:36px 44px;}' +
    ' .ds-img-wrap{position:absolute;display:inline-block;z-index:5;}' +
    ' .ds-img-wrap .ds-img{width:100%;height:auto;display:block;}' +
    ' .ds-img-handle,.ds-img-del,.ds-ui{display:none!important;}' +
    notasCss;
  const win  = window.open('', '_blank');
  win.document.write(
    '<!DOCTYPE html><html lang="pt-BR">' +
    '<head><meta charset="UTF-8"><title>Descritivo — ' + nome + (comNotas ? ' (com anotações)' : '') + '</title>' +
    '<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Jost:wght@300;400;500&display=swap" rel="stylesheet">' +
    '<style>' + _dsCssImprimir() + cssImg + pageCss + '</style></head>' +
    '<body>' + flexIni + '<div class="ds-print-wrap" style="' + wrapStyle + '">' + conteudo + '</div>' + flexFim + '</body></html>'
  );
  win.document.close();
  win.addEventListener('load', function () { win.focus(); win.print(); });
}

/* ── HELPERS ──────────────────────────────────────────────── */

function _tipoLabel(t) {
  var m = { casamento: 'Casamento', casamento_civil: 'Casamento Civil',
    aniversario: 'Aniversário', corporativo: 'Corporativo',
    batizado: 'Batizado', debutante: 'Debutante' };
  return m[t] || 'Evento';
}

function _fmtData(iso) {
  if (!iso) return '—';
  var d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function _li(txt) { return txt ? '<li>' + txt + '</li>' : ''; }

/* ── TEMPLATE DO DOCUMENTO ───────────────────────────────── */

function templateDescritivo(ev) {
  var eCasamento = !ev.tipo_evento || ev.tipo_evento === 'casamento' || ev.tipo_evento === 'casamento_civil';
  var temBuque   = ev.buque && ev.buque.toLowerCase().indexOf('sim') >= 0;

  /* ── CERIMÔNIA ── */
  var cerimHtml = '';
  if (eCasamento) {
    var altarItens = '';
    if (ev.altar_estrutura && !ev.altar_estrutura.toLowerCase().startsWith('não')) {
      altarItens += _li('Estrutura: ' + ev.altar_estrutura);
    } else {
      altarItens += _li('Estrutura floral — volume a definir');
    }
    altarItens += ev.altar_estilo
      ? _li('Estilo: ' + ev.altar_estilo)
      : _li('Aparador para celebrante + arranjo');

    var cortejoItens = ev.loc_cadeiras
      ? _li('Locação de cadeiras: ' + ev.loc_cadeiras)
      : _li('Passadeira — decoração a definir');
    if (ev.flores_caminho) cortejoItens += _li('Flores no caminho: ' + ev.flores_caminho);

    var welcomeItem = ev.welcome
      ? _li(ev.welcome)
      : _li('Arranjo para mesa de welcome drinks');

    var obsC = ev.obs_cerimonia ? '<p class="ds-nota">' + ev.obs_cerimonia + '</p>' : '';

    cerimHtml =
      '<div class="ds-secao">' +
        '<div class="ds-secao-titulo">Cerimônia</div>' +
        '<div class="ds-subsecao"><div class="ds-sub-titulo">Altar</div><ul>' + altarItens + '</ul></div>' +
        '<div class="ds-subsecao"><div class="ds-sub-titulo">Cortejo</div><ul>' + cortejoItens + '</ul></div>' +
        '<div class="ds-subsecao"><div class="ds-sub-titulo">Welcome drinks</div><ul>' + welcomeItem + '</ul></div>' +
        obsC +
      '</div>';
  }

  /* ── RECEPÇÃO ── */
  var mesasItens = '';
  if (ev.loc_mesas) mesasItens += _li('Locação de mesas: ' + ev.loc_mesas);
  else              mesasItens += _li('Locação de mesas — quantidade a confirmar');
  if (ev.mesa_posta)   mesasItens += _li('Mesa posta: ' + ev.mesa_posta);
  if (ev.arranjo_conv) mesasItens += _li('Arranjo dos convidados: ' + ev.arranjo_conv);
  else                 mesasItens += _li('Arranjos para as mesas — modelo a definir');

  var mesaFam = ev.mesa_familia
    ? '<div class="ds-subsecao"><div class="ds-sub-titulo">Mesa da família / casal</div><ul>' +
        _li(ev.arranjo_familia || 'Arranjo especial — a definir') + '</ul></div>'
    : '';

  var boloItens = ev.bolo_tam
    ? _li('Tamanho do bolo: ' + ev.bolo_tam)
    : _li('Composição decorativa — tamanho a confirmar');
  if (ev.qtd_doces) boloItens += _li('Docinhos: ' + ev.qtd_doces);
  if (ev.lembranca) boloItens += _li('Lembranças: ' + ev.lembranca);
  var obsD = ev.obs_doces ? '<p class="ds-nota">' + ev.obs_doces + '</p>' : '';

  var buffetItens = '';
  if (ev.buffet_tipo)  buffetItens += _li(ev.buffet_tipo);
  if (ev.buffet_mesas) buffetItens += _li('Mesas: ' + ev.buffet_mesas);
  if (ev.bar)          buffetItens += _li('Bar: ' + ev.bar);
  if (!buffetItens)    buffetItens = _li('Composição para mesas do buffet');
  var obsB = ev.obs_buffet ? '<p class="ds-nota">' + ev.obs_buffet + '</p>' : '';

  var loungeHtml = (ev.lounge && !ev.lounge.toLowerCase().startsWith('não'))
    ? '<div class="ds-subsecao"><div class="ds-sub-titulo">Lounge</div><ul>' + _li(ev.lounge) + '</ul></div>'
    : '';

  var recepHtml =
    '<div class="ds-secao">' +
      '<div class="ds-secao-titulo">Recepção</div>' +
      '<div class="ds-subsecao"><div class="ds-sub-titulo">Mesas dos convidados</div><ul>' + mesasItens + '</ul></div>' +
      mesaFam +
      '<div class="ds-subsecao"><div class="ds-sub-titulo">Mesa de bolo e doces</div><ul>' + boloItens + '</ul>' + obsD + '</div>' +
      '<div class="ds-subsecao"><div class="ds-sub-titulo">Buffet</div><ul>' + buffetItens + '</ul>' + obsB + '</div>' +
      loungeHtml +
    '</div>';

  /* ── BUQUÊ ── */
  var buqueHtml = temBuque
    ? '<div class="ds-secao"><div class="ds-secao-titulo">Buquê da noiva</div><ul>' +
        _li(ev.buque.indexOf('escolhido') >= 0 ? 'Modelo escolhido — a confirmar' : 'Modelo a definir') +
      '</ul></div>'
    : '';

  /* ── CENÁRIO ── */
  var cenarioHtml = ev.cenario
    ? '<div class="ds-secao"><div class="ds-secao-titulo">Cenário / fotos</div><ul>' + _li(ev.cenario) + '</ul></div>'
    : '';

  /* ── OPERACIONAL ── */
  var opHtml =
    '<div class="ds-secao">' +
      '<div class="ds-secao-titulo">Operacional</div>' +
      '<ul>' +
        '<li>Taxa de serviço / elaboração</li>' +
        '<li>Equipe de floristas</li>' +
        '<li>Equipe de montagem e desmontagem</li>' +
        '<li>Alimentação e deslocamento da equipe</li>' +
        '<li>Frete de flores, peças e estruturas</li>' +
      '</ul>' +
    '</div>';

  /* ── MONTAGEM FINAL ── */
  return '' +
    '<div class="ds-cabecalho">' +
      '<div>' +
        '<h2 class="ds-nomes">' + (ev.nomes || 'Nome do casal') + '</h2>' +
        '<div class="ds-tipo-data">' + _tipoLabel(ev.tipo_evento) + ' · ' + _fmtData(ev.data_evento) + '</div>' +
      '</div>' +
      '<div class="ds-contato">' +
        '<div class="ds-logo">Bruna Ximenes</div>' +
        '<div>Decoração floral para eventos</div>' +
        '<div>bruna.p.ximenes@gmail.com</div>' +
        '<div>(81) 99272-6432</div>' +
      '</div>' +
    '</div>' +

    '<div class="ds-ficha">' +
      '<div class="ds-ficha-grid">' +
        '<div><strong>Local:</strong> <span class="ds-ficha-val" data-campo="local_evento" contenteditable="true" data-placeholder="—">' + (ev.local_evento || '') + '</span></div>' +
        '<div><strong>Horário:</strong> ' + (ev.horario || '—') + '</div>' +
        '<div><strong>Estilo:</strong> ' + (ev.estilo || '—') + '</div>' +
        '<div><strong>Cerimonial:</strong> ' + (ev.cerimonial || '—') + '</div>' +
        '<div><strong>Paleta:</strong> ' + (ev.paleta || '—') + '</div>' +
        '<div><strong>Convidados:</strong> <span class="ds-ficha-val" data-campo="num_convidados" contenteditable="true" data-placeholder="—">' + (ev.num_convidados || '') + '</span><span class="ds-ficha-suf" contenteditable="false"' + (ev.num_convidados ? '' : ' style="display:none"') + '> pessoas</span></div>' +
      '</div>' +
    '</div>' +

    '<div class="ds-titulo-orc">Orçamento</div>' +

    cerimHtml +
    recepHtml +
    buqueHtml +
    cenarioHtml +
    opHtml +

    '<div class="ds-bloco-total">' +
      '<div class="ds-total-linha">' +
        '<span class="ds-total-label">Total geral</span>' +
        '<span class="ds-total-valor">' +
          '<span class="ds-rs">R$</span>' +
          '<span class="ds-editavel ds-ev-total" contenteditable="true" data-placeholder="__________"></span>' +
        '</span>' +
      '</div>' +
      '<div class="ds-grid-desc">' +
        '<div class="ds-desc-col">' +
          '<h4>Descritivo</h4>' +
          '<div class="ds-item"><span>Decoração floral</span><span class="ds-editavel ds-ev-val" contenteditable="true" data-placeholder="R$ ______"></span></div>' +
          '<div class="ds-item"><span>Locação de peças e estruturas</span><span class="ds-editavel ds-ev-val" contenteditable="true" data-placeholder="R$ ______"></span></div>' +
          '<div class="ds-item"><span>Locação de mobiliário</span><span class="ds-editavel ds-ev-val" contenteditable="true" data-placeholder="R$ ______"></span></div>' +
          '<div class="ds-item"><span>Operacional</span><span class="ds-editavel ds-ev-val" contenteditable="true" data-placeholder="R$ ______"></span></div>' +
        '</div>' +
        '<div class="ds-pgto-col">' +
          '<h4>Forma de pagamento</h4>' +
          '<p>Pix<br><strong>30%</strong> no fechamento<br><strong>70%</strong> até 10 dias antes do evento</p>' +
          '<br>' +
          '<h4>Chave Pix</h4>' +
          '<p>CNPJ: 23.667.854/0001-21</p>' +
        '</div>' +
      '</div>' +
    '</div>' +

    '<div class="ds-condicoes">' +
      '<div>' +
        '<h4>Montagem e desmontagem</h4>' +
        '<p>A montagem é feita dentro do horário permitido pela casa e entregamos até 1h antes do início. A desmontagem ocorre logo após o término, em horário acordado com a cliente.</p>' +
      '</div>' +
      '<div>' +
        '<h4>Observações</h4>' +
        '<p>Orçamento baseado nas informações do questionário. Sujeito a ajustes após visita ao local e alinhamento final.</p>' +
      '</div>' +
    '</div>' +

    '<div class="ds-validade">' +
      'Orçamento válido por 15 dias · Bruna Ximenes · bruna.p.ximenes@gmail.com' +
    '</div>';
}

/* ── CSS PARA A JANELA DE IMPRESSÃO ─────────────────────── */

function _dsCssImprimir() {
  return ':root{--verde:#3d5a47;--rosa:#c9847a;--creme:#faf7f2;}' +
    '*{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
    'body{font-family:\'Jost\',sans-serif;font-size:12.5px;color:#2c2c2c;background:#fff;padding:40px 48px;max-width:960px;margin:0 auto;line-height:1.65;}' +
    '.ds-cabecalho{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid var(--verde);padding-bottom:16px;margin-bottom:20px;}' +
    '.ds-nomes{font-family:\'Cormorant Garamond\',serif;font-size:26px;font-weight:600;color:var(--verde);letter-spacing:.03em;}' +
    '.ds-tipo-data{font-size:11.5px;color:#888;margin-top:3px;font-style:italic;}' +
    '.ds-contato{text-align:right;font-size:11px;color:#888;line-height:1.8;}' +
    '.ds-logo{font-family:\'Cormorant Garamond\',serif;font-size:15px;font-weight:600;color:var(--rosa);letter-spacing:.08em;text-transform:uppercase;margin-bottom:3px;}' +
    '.ds-ficha{background:var(--creme);border-left:3px solid var(--rosa);padding:10px 14px;margin-bottom:20px;font-size:12px;}' +
    '.ds-ficha-grid{display:grid;grid-template-columns:1fr 1fr;gap:1px 20px;}' +
    '.ds-ficha strong{color:var(--verde);font-weight:500;}' +
    '.ds-ficha-val:empty::before{content:attr(data-placeholder);color:#bbb;}' +
    '.ds-titulo-orc{font-family:\'Cormorant Garamond\',serif;font-size:17px;font-weight:700;color:#2c2c2c;text-transform:uppercase;letter-spacing:.14em;margin-bottom:18px;}' +
    '.ds-secao{margin-bottom:18px;}' +
    '.ds-secao-titulo{font-size:10px;font-weight:500;text-transform:uppercase;letter-spacing:.18em;color:var(--verde);border-bottom:1px solid #d5cfc7;padding-bottom:4px;margin-bottom:10px;}' +
    '.ds-subsecao{margin-bottom:10px;}' +
    '.ds-sub-titulo{font-weight:500;margin-bottom:3px;font-size:12.5px;}' +
    'ul{list-style:none;padding-left:0;}' +
    'ul li{padding-left:14px;position:relative;margin-bottom:1px;font-size:12px;}' +
    'ul li::before{content:"\\2013";position:absolute;left:0;color:var(--rosa);}' +
    'ul ul{padding-left:0;margin:1px 0;}ul ul li::before{content:"\\2022";font-size:16px;line-height:1;top:0;color:var(--verde);}' +
    '.ds-nota{font-style:italic;color:#888;font-size:11.5px;margin-top:4px;padding-left:14px;}' +
    '.ds-bloco-total{margin-top:20px;border-top:2px solid var(--verde);padding-top:12px;}' +
    '.ds-total-linha{display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;}' +
    '.ds-total-label{font-family:\'Cormorant Garamond\',serif;font-size:17px;font-weight:700;color:var(--verde);text-transform:uppercase;letter-spacing:.06em;}' +
    '.ds-total-valor{display:flex;align-items:center;gap:6px;}' +
    '.ds-rs{font-family:\'Cormorant Garamond\',serif;font-size:20px;font-weight:700;color:var(--verde);}' +
    '.ds-ev-total{border-bottom:2px dashed var(--verde);min-width:140px;display:inline-block;font-family:\'Cormorant Garamond\',serif;font-size:20px;font-weight:700;color:var(--verde);text-align:right;}' +
    '.ds-ev-total:empty::before{content:attr(data-placeholder);color:#bbb;}' +
    '.ds-grid-desc{display:grid;grid-template-columns:1fr 240px;gap:16px 24px;margin-bottom:16px;}' +
    '.ds-desc-col{display:grid;grid-template-columns:max-content 1fr;column-gap:12px;align-content:start;}' +
    '.ds-desc-col h4{grid-column:1/-1;font-size:10px;font-weight:500;text-transform:uppercase;letter-spacing:.15em;color:#888;margin-bottom:6px;}' +
    '.ds-item{display:contents;}' +
    '.ds-item>span{padding:3px 0;border-bottom:1px dotted #e0dbd4;font-size:12px;}' +
    '.ds-ev-val{padding:3px 0;border-bottom:1px dashed #bbb;font-family:\'Jost\',sans-serif;font-size:12px;color:var(--verde);font-weight:500;min-width:80px;display:inline-block;}' +
    '.ds-ev-val:empty::before{content:attr(data-placeholder);color:#bbb;}' +
    '.ds-pgto-col h4{font-size:10px;font-weight:500;text-transform:uppercase;letter-spacing:.15em;color:#888;margin-bottom:6px;}' +
    '.ds-pgto-col p{font-size:12px;line-height:2;}' +
    '.ds-condicoes{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:12px;padding-top:10px;border-top:1px solid #e0dbd4;font-size:11.5px;}' +
    '.ds-condicoes h4{font-size:10px;font-weight:500;text-transform:uppercase;letter-spacing:.1em;color:#888;margin-bottom:6px;}' +
    '.ds-condicoes p{color:#666;line-height:1.6;}' +
    '.ds-validade{text-align:center;font-size:10.5px;color:#aaa;margin-top:24px;padding-top:10px;border-top:1px solid #eee;}' +
    '@media print{.ds-ev-total:empty::before,.ds-ev-val:empty::before{display:none;}.ds-ev-total,.ds-ev-val{border-bottom:none;}}';
}
