/* ============================================================
   painel-interno.js — Controle interno de custos (internal_costs)
   ============================================================ */

let internoItems = { flores: [], mobilia: [], materiais: [], equipe: [] };

/* ── CARREGAR ───────────────────────────────────────────────── */
async function carregarItensInterno() {
  if (!eventoAtual) return;

  const { data, error } = await sb
    .from('internal_costs')
    .select('*')
    .eq('event_id', eventoAtual.id)
    .order('tipo').order('ordem');

  if (error) return;

  internoItems = { flores: [], mobilia: [], materiais: [], equipe: [] };
  (data || []).forEach(item => {
    if (internoItems[item.tipo]) internoItems[item.tipo].push(item);
  });

  renderInterno();
  updateTotais();
}

/* ── RENDERIZAR ─────────────────────────────────────────────── */
function renderInterno() {
  renderForn('flores');
  renderForn('mobilia');
  renderForn('materiais');
  renderEquipe();
  atualizarTotaisInterno();
  updateTotais();
}

function renderForn(tipo) {
  const container = document.getElementById('items-' + tipo);
  if (!container) return;
  container.innerHTML = '';

  internoItems[tipo].forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'item-row';
    row.style.gridTemplateColumns = '1fr 70px 100px 90px 28px';
    const subtotal = (parseFloat(item.valor) || 0) * (parseFloat(item.qtd) || 1);
    row.innerHTML = `
      <input type="text" placeholder="Nome do fornecedor" value="${item.nome || ''}"
        style="width:100%" oninput="internoItems['${tipo}'][${idx}].nome=this.value"
        onblur="salvarItemInterno('${tipo}',${idx})">
      <input type="number" min="1" value="${item.qtd || 1}"
        style="width:100%" oninput="internoItems['${tipo}'][${idx}].qtd=parseFloat(this.value)||1;updateLinhaInterno('${tipo}',${idx});updateTotais();_atualizarTotalForn('${tipo}',${idx})"
        onblur="salvarItemInterno('${tipo}',${idx})">
      <input type="number" placeholder="0,00" value="${item.valor || ''}"
        style="width:100%" oninput="internoItems['${tipo}'][${idx}].valor=parseFloat(this.value)||0;updateLinhaInterno('${tipo}',${idx});updateTotais();_atualizarTotalForn('${tipo}',${idx})"
        onblur="salvarItemInterno('${tipo}',${idx})">
      <div class="item-total" id="toti-${tipo}-${idx}" style="align-self:center;text-align:right;font-size:13px;font-weight:500;color:var(--verde);padding-right:2px">${fmt(subtotal)}</div>
      <button class="rm-btn" onclick="removerItemInterno('${tipo}',${idx})">×</button>`;
    container.appendChild(row);
    container.appendChild(_blocoLinkForn(tipo, idx, item));
    container.appendChild(_blocoPagForn(tipo, idx, item));
  });
}

/* Pedido do fornecedor: link (acesso direto) e/ou PDF anexado */
function _blocoLinkForn(tipo, idx, item) {
  const wrap = document.createElement('div');
  wrap.className = 'forn-anexos';

  // Linha 1 — link do pedido (quando o fornecedor manda link)
  const linkDiv = document.createElement('div');
  linkDiv.className = 'forn-link';
  const link = (item.link || '').replace(/"/g, '&quot;');
  const temLink = !!(item.link && ('' + item.link).trim());
  linkDiv.innerHTML =
    '<span class="forn-check' + (temLink ? ' tem' : '') + '" id="chklink-' + tipo + '-' + idx + '" title="Tem link">✓</span>' +
    '<input type="url" class="forn-link-input" placeholder="🔗 Link do pedido (o fornecedor mandou?)" value="' + link + '" ' +
      'oninput="internoItems[\'' + tipo + '\'][' + idx + '].link=this.value;_atualizarCheckLink(\'' + tipo + '\',' + idx + ')" ' +
      'onblur="salvarItemInterno(\'' + tipo + '\',' + idx + ')">' +
    '<button class="forn-link-abrir" onclick="_abrirLinkForn(\'' + tipo + '\',' + idx + ')">abrir</button>';
  wrap.appendChild(linkDiv);

  // Linha 2 — PDF do pedido (quando o fornecedor manda arquivo em vez de link)
  const arqDiv = document.createElement('div');
  arqDiv.className = 'forn-link';
  const inputId = 'fornpdf-' + tipo + '-' + idx;
  const temArq = !!(item.arquivo && ('' + item.arquivo).trim());
  let h =
    '<span class="forn-check' + (temArq ? ' tem' : '') + '" title="Tem PDF">✓</span>' +
    '<input type="file" accept="application/pdf,.pdf" style="display:none" id="' + inputId + '" ' +
      'onchange="_uploadPdfForn(\'' + tipo + '\',' + idx + ',this)">';
  if (temArq) {
    h +=
      '<span class="forn-arq-nome" title="PDF do pedido anexado">📄 PDF do pedido anexado</span>' +
      '<button class="forn-link-abrir" onclick="_abrirPdfForn(\'' + tipo + '\',' + idx + ')">abrir</button>' +
      '<button class="forn-link-trocar" onclick="document.getElementById(\'' + inputId + '\').click()">trocar</button>' +
      '<button class="rm-btn" title="Remover PDF" onclick="_removerPdfForn(\'' + tipo + '\',' + idx + ')">×</button>';
  } else {
    h +=
      '<button class="forn-link-abrir forn-anexar-pdf" onclick="document.getElementById(\'' + inputId + '\').click()">📎 Anexar PDF do pedido</button>';
  }
  arqDiv.innerHTML = h;
  wrap.appendChild(arqDiv);

  // Linha 3 — imagem do pedido (print: colar com Ctrl+V ou escolher arquivo)
  const imgDiv = document.createElement('div');
  imgDiv.className = 'forn-link';
  const inputImgId = 'fornimg-' + tipo + '-' + idx;
  const temImg = !!(item.imagem && ('' + item.imagem).trim());
  let hi =
    '<span class="forn-check' + (temImg ? ' tem' : '') + '" title="Tem imagem">✓</span>' +
    '<input type="file" accept="image/*" style="display:none" id="' + inputImgId + '" ' +
      'onchange="_uploadImgForn(\'' + tipo + '\',' + idx + ',this)">';
  if (temImg) {
    hi +=
      '<img class="forn-img-thumb" src="' + ('' + item.imagem).replace(/"/g, '&quot;') + '" ' +
        'title="Abrir imagem" onclick="_abrirImgForn(\'' + tipo + '\',' + idx + ')">' +
      '<span class="forn-arq-nome">🖼️ Imagem anexada</span>' +
      '<button class="forn-link-abrir" onclick="_abrirImgForn(\'' + tipo + '\',' + idx + ')">abrir</button>' +
      '<button class="forn-link-trocar" onclick="document.getElementById(\'' + inputImgId + '\').click()">trocar</button>' +
      '<button class="rm-btn" title="Remover imagem" onclick="_removerImgForn(\'' + tipo + '\',' + idx + ')">×</button>';
  } else {
    hi +=
      '<span class="forn-img-colar" tabindex="0" contenteditable="true" ' +
        'onpaste="_colarImgForn(event,\'' + tipo + '\',' + idx + ')" ' +
        'onkeydown="return event.ctrlKey||event.metaKey" ' +
        'data-ph="📋 Clique e cole o print aqui (Ctrl+V)"></span>' +
      '<button class="forn-link-abrir forn-anexar-pdf" onclick="document.getElementById(\'' + inputImgId + '\').click()">📎 Escolher imagem</button>';
  }
  imgDiv.innerHTML = hi;
  wrap.appendChild(imgDiv);

  return wrap;
}

/* Sobe a imagem (print) do fornecedor para o Storage e devolve a URL pública */
async function _uploadImgBlobForn(blob) {
  const base = eventoAtual ? eventoAtual.id : 'geral';
  const png = blob && blob.type === 'image/png';
  const ext = png ? '.png' : '.jpg';
  const nome = base + '/fornecedores/img-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + ext;
  const { error } = await sb.storage.from('descritivos')
    .upload(nome, blob, { contentType: png ? 'image/png' : 'image/jpeg', upsert: true });
  if (error) throw error;
  return sb.storage.from('descritivos').getPublicUrl(nome).data.publicUrl;
}

/* Reduz a imagem antes de enviar (não pesar no Storage). Reaproveita o
   _redimensionarBlob do descritivo se existir; senão usa o blob original. */
async function _prepararImgForn(blob) {
  if (typeof _redimensionarBlob === 'function') {
    try { return await _redimensionarBlob(blob, 1200, 0.75); } catch (e) { /* usa original */ }
  }
  return blob;
}

async function _gravarImgForn(tipo, idx, blob) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  if (!item || !blob) return;
  if (blob.size > 15 * 1024 * 1024) { toast('Imagem muito grande (máx. 15 MB).', 'erro'); return; }
  toast('Enviando imagem...');
  try {
    const menor = await _prepararImgForn(blob);
    const url = await _uploadImgBlobForn(menor);
    item.imagem = url;
    await salvarItemInterno(tipo, idx);
    toast('Imagem anexada ✓');
    renderInterno();
  } catch (e) {
    console.error('upload img forn', e);
    toast('Erro ao enviar a imagem.', 'erro');
  }
}

/* Colar print (Ctrl+V) na áreazinha de colar */
function _colarImgForn(e, tipo, idx) {
  const dt = e.clipboardData;
  if (!dt) return;
  const itens = dt.items || [];
  for (let i = 0; i < itens.length; i++) {
    if (itens[i].type && itens[i].type.indexOf('image') === 0) {
      e.preventDefault();
      const blob = itens[i].getAsFile();
      if (blob) _gravarImgForn(tipo, idx, blob);
      return;
    }
  }
  // alguns navegadores trazem em files
  const arqs = dt.files || [];
  for (let i = 0; i < arqs.length; i++) {
    if (arqs[i].type && arqs[i].type.indexOf('image') === 0) {
      e.preventDefault();
      _gravarImgForn(tipo, idx, arqs[i]);
      return;
    }
  }
  e.preventDefault();
  toast('Não encontrei uma imagem na área de transferência. Copie o print e tente de novo.', 'erro');
}

/* Escolher imagem por arquivo (bom no tablet: galeria/câmera) */
function _uploadImgForn(tipo, idx, inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  if (!/^image\//.test(file.type)) { toast('Escolha um arquivo de imagem.', 'erro'); inputEl.value = ''; return; }
  _gravarImgForn(tipo, idx, file);
  inputEl.value = '';
}

function _abrirImgForn(tipo, idx) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  const u = item && item.imagem ? ('' + item.imagem).trim() : '';
  if (!u) { toast('Nenhuma imagem anexada.', 'erro'); return; }
  window.open(u, '_blank');
}

async function _removerImgForn(tipo, idx) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  if (!item || !item.imagem) return;
  if (!confirm('Remover a imagem anexada deste fornecedor?')) return;
  const url = '' + item.imagem;
  const caminho = url.split('/descritivos/')[1];
  item.imagem = null;
  await salvarItemInterno(tipo, idx);
  if (caminho) {
    try { await sb.storage.from('descritivos').remove([decodeURIComponent(caminho.split('?')[0])]); } catch (e) { /* ignora */ }
  }
  renderInterno();
}

function _abrirLinkForn(tipo, idx) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  let l = item && item.link ? item.link.trim() : '';
  if (!l) { toast('Cole o link do pedido primeiro.', 'erro'); return; }
  if (!/^https?:\/\//i.test(l)) l = 'https://' + l;   // completa se faltar o http
  window.open(l, '_blank');
}

/* Acende/apaga o ✓ verde do link conforme ela digita ou cola */
function _atualizarCheckLink(tipo, idx) {
  const el = document.getElementById('chklink-' + tipo + '-' + idx);
  if (!el) return;
  const item = internoItems[tipo] && internoItems[tipo][idx];
  const tem = !!(item && item.link && ('' + item.link).trim());
  el.classList.toggle('tem', tem);
}

/* Sobe o PDF para o Storage (bucket "descritivos", subpasta fornecedores/) */
async function _uploadArquivoForn(file) {
  const base = eventoAtual ? eventoAtual.id : 'geral';
  const nome = base + '/fornecedores/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.pdf';
  const { error } = await sb.storage.from('descritivos')
    .upload(nome, file, { contentType: 'application/pdf', upsert: true });
  if (error) throw error;
  return sb.storage.from('descritivos').getPublicUrl(nome).data.publicUrl;
}

async function _uploadPdfForn(tipo, idx, inputEl) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!item || !file) return;
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name || '')) {
    toast('Anexe um arquivo PDF.', 'erro'); inputEl.value = ''; return;
  }
  if (file.size > 15 * 1024 * 1024) {
    toast('O PDF é muito grande (máximo 15 MB).', 'erro'); inputEl.value = ''; return;
  }
  toast('Enviando PDF...');
  try {
    const url = await _uploadArquivoForn(file);
    item.arquivo = url;
    await salvarItemInterno(tipo, idx);
    toast('PDF anexado ✓');
    renderInterno();
  } catch (e) {
    toast('Erro ao enviar o PDF.', 'erro');
  }
  inputEl.value = '';
}

function _abrirPdfForn(tipo, idx) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  const u = item && item.arquivo ? ('' + item.arquivo).trim() : '';
  if (!u) { toast('Nenhum PDF anexado.', 'erro'); return; }
  window.open(u, '_blank');
}

async function _removerPdfForn(tipo, idx) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  if (!item || !item.arquivo) return;
  if (!confirm('Remover o PDF anexado deste fornecedor?')) return;
  const url = '' + item.arquivo;
  const caminho = url.split('/descritivos/')[1];
  item.arquivo = null;
  await salvarItemInterno(tipo, idx);
  if (caminho) {
    try { await sb.storage.from('descritivos').remove([decodeURIComponent(caminho.split('?')[0])]); } catch (e) { /* ignora */ }
  }
  renderInterno();
}

function renderEquipe() {
  const container = document.getElementById('items-equipe');
  if (!container) return;
  container.innerHTML = '';

  internoItems.equipe.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'item-row';
    row.style.gridTemplateColumns = '1fr 1fr 70px 100px 90px 28px';
    const subtotal = (parseFloat(item.valor) || 0) * (parseFloat(item.qtd) || 1);
    row.innerHTML = `
      <input type="text" placeholder="Nome" value="${item.nome || ''}"
        style="width:100%" oninput="internoItems.equipe[${idx}].nome=this.value"
        onblur="salvarItemInterno('equipe',${idx})">
      <input type="text" placeholder="Função / dia" value="${item.funcao || ''}"
        style="width:100%" oninput="internoItems.equipe[${idx}].funcao=this.value"
        onblur="salvarItemInterno('equipe',${idx})">
      <input type="number" min="1" value="${item.qtd || 1}"
        style="width:100%" oninput="internoItems.equipe[${idx}].qtd=parseFloat(this.value)||1;updateLinhaInterno('equipe',${idx});updateTotais();_atualizarTotalForn('equipe',${idx})"
        onblur="salvarItemInterno('equipe',${idx})">
      <input type="number" placeholder="0,00" value="${item.valor || ''}"
        style="width:100%" oninput="internoItems.equipe[${idx}].valor=parseFloat(this.value)||0;updateLinhaInterno('equipe',${idx});updateTotais();_atualizarTotalForn('equipe',${idx})"
        onblur="salvarItemInterno('equipe',${idx})">
      <div class="item-total" id="toti-equipe-${idx}" style="align-self:center;text-align:right;font-size:13px;font-weight:500;color:var(--verde);padding-right:2px">${fmt(subtotal)}</div>
      <button class="rm-btn" onclick="removerItemInterno('equipe',${idx})">×</button>`;
    container.appendChild(row);
    container.appendChild(_blocoPagForn('equipe', idx, item));
  });
}

/* Atualiza só o total (Qtd × Valor) da linha editada */
function updateLinhaInterno(tipo, idx) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  const cell = document.getElementById(`toti-${tipo}-${idx}`);
  if (item && cell) {
    cell.textContent = fmt((parseFloat(item.valor) || 0) * (parseFloat(item.qtd) || 1));
  }
}

/* ── ADICIONAR ──────────────────────────────────────────────── */
async function addForn(tipo) {
  if (!eventoAtual) return;
  const ordem = internoItems[tipo].length;
  const { data, error } = await sb
    .from('internal_costs')
    .insert([{ event_id: eventoAtual.id, tipo, nome: '', qtd: 1, valor: 0, ordem }])
    .select().single();
  if (error) { toast('Erro ao adicionar.', 'erro'); return; }
  internoItems[tipo].push(data);
  renderInterno();
}

async function addEquipe() {
  if (!eventoAtual) return;
  const ordem = internoItems.equipe.length;
  const { data, error } = await sb
    .from('internal_costs')
    .insert([{ event_id: eventoAtual.id, tipo: 'equipe', nome: '', funcao: '', qtd: 1, valor: 0, ordem }])
    .select().single();
  if (error) { toast('Erro ao adicionar.', 'erro'); return; }
  internoItems.equipe.push(data);
  renderInterno();
}

/* ── SALVAR ─────────────────────────────────────────────────── */
async function salvarItemInterno(tipo, idx) {
  const item = internoItems[tipo][idx];
  if (!item || !item.id) return;

  const update = { nome: item.nome || '', qtd: item.qtd || 1, valor: item.valor || 0, link: item.link || null, arquivo: item.arquivo || null, imagem: item.imagem || null };
  if (tipo === 'equipe') update.funcao = item.funcao || '';

  await sb.from('internal_costs').update(update).eq('id', item.id);
}

/* ── REMOVER ────────────────────────────────────────────────── */
async function removerItemInterno(tipo, idx) {
  const item = internoItems[tipo][idx];
  if (item && item.id) {
    await sb.from('internal_costs').delete().eq('id', item.id);
  }
  internoItems[tipo].splice(idx, 1);
  renderInterno();
}

/* ── CÁLCULO CUSTO TOTAL ────────────────────────────────────── */
function calcCusto() {
  let total = 0;
  ['flores', 'mobilia', 'materiais', 'equipe'].forEach(tipo => {
    internoItems[tipo].forEach(i => { total += (parseFloat(i.valor) || 0) * (parseFloat(i.qtd) || 1); });
  });
  return total;
}

/* ── PAGAMENTOS AOS FORNECEDORES ────────────────────────────── */
function _blocoPagForn(tipo, idx, item) {
  const div = document.createElement('div');
  div.className = 'forn-pgtos';
  const pgs = item.pagamentos || [];
  let html = '';
  if (pgs.length) {
    html += '<div class="forn-pgtos-tit">Pagamentos a este fornecedor</div>';
    html += pgs.map((p, j) =>
      '<div class="pgto-linha">' +
        '<input type="date" value="' + (p.data || '') + '" ' +
          'oninput="internoItems[\'' + tipo + '\'][' + idx + '].pagamentos[' + j + '].data=this.value" ' +
          'onchange="salvarPagForn(\'' + tipo + '\',' + idx + ')">' +
        '<input type="number" placeholder="0,00" value="' + (p.valor || '') + '" ' +
          'oninput="internoItems[\'' + tipo + '\'][' + idx + '].pagamentos[' + j + '].valor=parseFloat(this.value)||0;atualizarTotaisInterno();_atualizarTotalForn(\'' + tipo + '\',' + idx + ')" ' +
          'onchange="salvarPagForn(\'' + tipo + '\',' + idx + ')">' +
        '<button class="rm-btn" onclick="removerPagForn(\'' + tipo + '\',' + idx + ',' + j + ')">×</button>' +
      '</div>').join('');
  }
  html += '<div class="forn-resumo" id="fornpago-' + tipo + '-' + idx + '">' + _resumoFornHTML(item) + '</div>';
  html += '<div class="forn-pgto-acoes">' +
            '<button class="add-pgto" onclick="addPagForn(\'' + tipo + '\',' + idx + ')">+ pagamento</button>' +
            '<button class="add-pgto quitar-btn" onclick="quitarForn(\'' + tipo + '\',' + idx + ')">✓ pagar integral</button>' +
          '</div>';
  div.innerHTML = html;
  return div;
}

/* Resumo do quanto já foi pago a este fornecedor x total devido */
function _resumoFornHTML(item) {
  const devido = (parseFloat(item.valor) || 0) * (parseFloat(item.qtd) || 1);
  const pago   = (item.pagamentos || []).reduce((s, p) => s + (parseFloat(p.valor) || 0), 0);
  if (devido <= 0 && pago <= 0) return '';
  const falta = devido - pago;
  let status;
  if (Math.abs(falta) <= 0.005)      status = '<span class="forn-ok">✓ Quitado</span>';
  else if (falta > 0)                status = '<span class="forn-falta">Falta ' + fmt(falta) + '</span>';
  else                               status = '<span class="forn-ok">Pago a mais ' + fmt(-falta) + '</span>';
  return 'Pago <strong>' + fmt(pago) + '</strong> de ' + fmt(devido) + ' · ' + status;
}
function _atualizarTotalForn(tipo, idx) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  const el = document.getElementById('fornpago-' + tipo + '-' + idx);
  if (item && el) el.innerHTML = _resumoFornHTML(item);
}

async function addPagForn(tipo, idx) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  if (!item) return;
  if (!Array.isArray(item.pagamentos)) item.pagamentos = [];
  item.pagamentos.push({ data: new Date().toISOString().slice(0, 10), valor: 0 });
  await salvarPagForn(tipo, idx);
  renderInterno();
}

/* Pagamento integral num clique: lança o que ainda falta, com a data de hoje */
async function quitarForn(tipo, idx) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  if (!item) return;
  const devido = (parseFloat(item.valor) || 0) * (parseFloat(item.qtd) || 1);
  if (devido <= 0) { toast('Preencha o valor deste fornecedor primeiro.', 'erro'); return; }
  const pago = (item.pagamentos || []).reduce((s, p) => s + (parseFloat(p.valor) || 0), 0);
  const falta = Math.round((devido - pago) * 100) / 100;
  if (falta <= 0.005) { toast('Este fornecedor já está quitado ✓'); return; }
  if (!Array.isArray(item.pagamentos)) item.pagamentos = [];
  item.pagamentos.push({ data: new Date().toISOString().slice(0, 10), valor: falta });
  await salvarPagForn(tipo, idx);
  renderInterno();
  toast('Pagamento de ' + fmt(falta) + ' lançado ✓');
}

async function removerPagForn(tipo, idx, j) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  if (!item || !item.pagamentos) return;
  item.pagamentos.splice(j, 1);
  await salvarPagForn(tipo, idx);
  renderInterno();
}

async function salvarPagForn(tipo, idx) {
  const item = internoItems[tipo] && internoItems[tipo][idx];
  if (!item || !item.id) return;
  const { error } = await sb.from('internal_costs')
    .update({ pagamentos: item.pagamentos || [] }).eq('id', item.id);
  if (error) toast('Erro ao salvar pagamento.', 'erro');
  else atualizarTotaisInterno();
}

function calcTotalPagoFornecedores() {
  let total = 0;
  ['flores', 'mobilia', 'materiais', 'equipe'].forEach(tipo => {
    (internoItems[tipo] || []).forEach(i => {
      (i.pagamentos || []).forEach(p => { total += parseFloat(p.valor) || 0; });
    });
  });
  return total;
}

/* Converte texto de valor em BR (ex.: "R$ 8.000,00") para número */
function _parseValorBR(v) {
  if (v == null) return 0;
  let s = ('' + v).replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');   // vírgula = decimal
  else s = s.replace(/\./g, '');                                          // pontos = milhar
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

/* Lê o valor do "Total geral" digitado no descritivo (ds-ev-total) */
function _totalDescritivo() {
  let txt = '';
  const live = document.querySelector('#descritivo-doc .ds-ev-total');
  if (live) txt = live.textContent;
  else {
    const html = (eventoAtual && eventoAtual.descritivo_html) || '';
    if (html.indexOf('ds-ev-total') >= 0) {
      const d = document.createElement('div');
      d.innerHTML = html;
      const sp = d.querySelector('.ds-ev-total');
      if (sp) txt = sp.textContent;
    }
  }
  return _parseValorBR(txt);
}

/* Total de venda do evento: orçamento se houver; senão o total do descritivo; senão o valor do contrato */
function _totalVendaEvento() {
  if (typeof calcVenda === 'function' && calcVenda() > 0) return calcVenda();
  const d = _totalDescritivo();
  if (d > 0) return d;
  return _parseValorBR(eventoAtual && eventoAtual.contrato_valor);
}

/* Totais no topo do Controle interno: 4 valores (recebido/pendente do cliente,
   pago/pendente aos fornecedores) */
function atualizarTotaisInterno() {
  const el = document.getElementById('metrics-int-topo');
  if (!el) return;

  const rec  = (typeof calcTotalRecebido === 'function') ? calcTotalRecebido() : 0;
  const totalCliente = _totalVendaEvento();   // orçamento → descritivo → contrato
  const pendCliente = totalCliente - rec;

  const pago = calcTotalPagoFornecedores();
  const devidoForn = (typeof calcCusto === 'function') ? calcCusto() : 0;
  const pendForn = devidoForn - pago;

  const vPendCli  = totalCliente > 0 ? fmt(Math.max(0, pendCliente)) : '—';
  const clsPendCli = totalCliente <= 0 ? '' : (pendCliente > 0.005 ? 'bad' : 'ok');
  const vPendForn = fmt(Math.max(0, pendForn));
  const clsPendForn = pendForn > 0.005 ? 'bad' : 'ok';

  el.innerHTML =
    metricHTML('Total recebido do cliente', fmt(rec), 'ok') +
    metricHTML('Valor pendente do cliente', vPendCli, clsPendCli) +
    metricHTML('Total pago a fornecedores', fmt(pago), '') +
    metricHTML('Valor pendente dos fornecedores', vPendForn, clsPendForn);

  // Segunda linha no topo: repete Total de venda / custo / lucro (mesma conta do rodapé),
  // sem remover os do rodapé (#metrics-int, montado em updateTotais).
  const el2 = document.getElementById('metrics-int-topo2');
  if (el2) {
    const venda = (typeof _totalVendaEvento === 'function') ? _totalVendaEvento() : 0;
    const custo = (typeof calcCusto === 'function') ? calcCusto() : 0;
    const lucro = venda - custo;
    el2.innerHTML =
      metricHTML('Total de venda', fmt(venda), '') +
      metricHTML('Total de custo', fmt(custo), 'bad') +
      metricHTML('Lucro do evento', fmt(lucro), lucro >= 0 ? 'ok' : 'bad');
  }
}
