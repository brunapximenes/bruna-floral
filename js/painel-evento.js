/* ============================================================
   painel-evento.js — Abrir, carregar e editar um evento
   ============================================================ */

let eventoAtual = null;   // objeto completo do evento aberto
let tipoAtual   = 'casamento';

/* ── Mapa de orçamentos prontos (nome do cliente → arquivo em /orcamentos) ──
   Para vincular um novo orçamento a um cliente, basta adicionar uma linha aqui
   com o nome exatamente como aparece no painel e o nome do arquivo (sem .html). */
const ORCAMENTOS = {
  'aline e mateus':          'aline-mateus',
  'ana laura e luis':        'ana-laura-luis',
  'pedro e sabrina':         'pedro-sabrina',
  'cynthia e josuelligton':  'cynthia-josuelligton',
  'isabella e david':        'isabella-david',
  'julia e arthur':          'julia-arthur',
};

/* Normaliza o nome para casar sem depender de acento/maiúscula/espaço */
function _normNome(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // remove acentos
    .replace(/\s+/g, ' ')
    .trim();
}

function orcamentoDoEvento(ev) {
  if (!ev) return null;
  return ev.orcamento_slug || ORCAMENTOS[_normNome(ev.nomes)] || null;
}

/* ── NAVEGAÇÃO ──────────────────────────────────────────────── */
let _abrindoEvento = false;
async function abrirEvento(id) {
  if (_abrindoEvento) return;          // evita abrir duas vezes num clique duplo
  _abrindoEvento = true;
  try {
    // Busca PRIMEIRO (com tentativas): no 1º clique após logar, o banco pode
    // estar "acordando" e a 1ª consulta volta vazia. Só troca de tela quando
    // os dados chegam — assim o evento nunca abre em branco.
    let data = null, error = null;
    for (let tent = 0; tent < 3; tent++) {
      const r = await sb.from('events').select('*').eq('id', id).single();
      data = r.data; error = r.error;
      if (data && !error) break;
      if (typeof garantirSessao === 'function') await garantirSessao();   // token vencido?
      await new Promise(res => setTimeout(res, 400));
    }
    if (error || !data) { toast('Não consegui abrir o evento agora. Tente de novo.', 'erro'); return; }

    eventoAtual = data;
    tipoAtual   = data.tipo_evento || 'casamento';

    document.getElementById('tela-lista').classList.remove('active');
    document.getElementById('tela-evento').classList.add('active');
    window.scrollTo({ top: 0 });

    preencherCampos(data);
    aplicarConfigTipo();
    document.getElementById('status-select').value = data.status || 'novo';
    document.getElementById('evento-nome-header').value = data.nomes || '';

    // Botão "Ver orçamento" — só aparece se o evento tiver um orçamento vinculado
    const btnOrc = document.getElementById('btn-ver-orcamento');
    btnOrc.style.display = orcamentoDoEvento(data) ? '' : 'none';

    // Carregar aba ativa (padrão = descritivo)
    goAba('descritivo', document.querySelector('.aba[data-aba="descritivo"]'));
    carregarDescritivo();

    // Carregar financeiro em background
    await Promise.all([
      carregarItensOrcamento(),
      carregarItensInterno()
    ]);
  } finally {
    _abrindoEvento = false;
  }
}

function abrirOrcamentoExterno() {
  const slug = orcamentoDoEvento(eventoAtual);
  if (!slug) return;
  window.open('/orcamentos/' + slug + '.html', '_blank');
}

function voltarLista() {
  document.getElementById('tela-evento').classList.remove('active');
  document.getElementById('tela-lista').classList.add('active');
  carregarLista();
}

/* ── EXCLUIR / ARQUIVAR ─────────────────────────────────────── */
function confirmarExcluir() {
  if (!eventoAtual) return;
  document.getElementById('modal-excluir').style.display = 'flex';
}

function fecharModalExcluir() {
  document.getElementById('modal-excluir').style.display = 'none';
}

async function arquivarEvento() {
  if (!eventoAtual) return;
  const { error } = await sb
    .from('events')
    .update({ status: 'arquivado' })
    .eq('id', eventoAtual.id);
  fecharModalExcluir();
  if (error) { toast('Erro ao arquivar.', 'erro'); return; }
  toast('Evento arquivado ✓');
  voltarLista();
}

async function excluirEvento() {
  if (!eventoAtual) return;
  const { error } = await sb
    .from('events')
    .delete()
    .eq('id', eventoAtual.id);
  fecharModalExcluir();
  if (error) { toast('Erro ao excluir.', 'erro'); return; }
  toast('Evento excluído ✓');
  voltarLista();
}

function goAba(id, btn) {
  document.querySelectorAll('.pag').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.aba').forEach(a => a.classList.remove('active'));
  document.getElementById('pag-' + id).classList.add('active');
  if (btn) btn.classList.add('active');
  const calc = document.getElementById('calc');
  if (calc) {
    const mostrar = ['orcamento', 'interno', 'pagamento'].includes(id);
    calc.style.display = mostrar ? '' : 'none';
    if (mostrar && typeof initCalc === 'function') initCalc();
  }
}

/* ── PREENCHER CAMPOS ───────────────────────────────────────── */
function preencherCampos(d) {
  // Campos mapeados: id do input → chave no banco
  const mapa = {
    'nomes':          d.nomes,
    'telefone':       d.telefone,
    'origem':         d.origem,
    'local':          d.local_evento,
    'data':           d.data_evento,
    'horario':        d.horario,
    'pessoas':        d.num_convidados,
    'cerimonial':     d.cerimonial,
    'estilo':         d.estilo,
    'paleta':         d.paleta,
    'tema-corp':      d.tema_corp,
    'budget-cliente': d.budget_cliente,
    'obs-geral':      d.obs_geral,
    'notas-internas': d.notas_internas,

    // Específicos
    'aniver-idade':   d.aniver_idade,
    'mae-aniver':     d.tipo_evento === 'aniversario' ? d.mae_responsavel : null,
    'mae-batizado':   d.tipo_evento === 'batizado'    ? d.mae_responsavel : null,

    // Cerimônia
    'mesmo-end':       d.mesmo_end,
    'ambientes':       d.ambientes,
    'loc-cadeiras':    d.loc_cadeiras,
    'flores-caminho':  d.flores_caminho,
    'altar-estilo':    d.altar_estilo,
    'altar-estrutura': d.altar_estrutura,
    'welcome':         d.welcome,
    'obs-cerimonia':   d.obs_cerimonia,

    // Convidados
    'loc-mesas':       d.loc_mesas,
    'mesa-posta':      d.mesa_posta,
    'arranjo-conv':    d.arranjo_conv,
    'mesa-familia':    d.mesa_familia,
    'arranjo-familia': d.arranjo_familia,
    'obs-conv':        d.obs_conv,

    // Bolo
    'bolo-junto':      d.bolo_junto,
    'bolo-tam':        d.bolo_tam,
    'qtd-doces':       d.qtd_doces,
    'lembranca':       d.lembranca,
    'lembranca-area':  d.lembranca_area,
    'obs-doces':       d.obs_doces,

    // Buffet
    'buffet-tipo':     d.buffet_tipo,
    'buffet-mesas':    d.buffet_mesas,
    'bar':             d.bar,
    'obs-buffet':      d.obs_buffet,

    // Demais
    'lounge':          d.lounge,
    'banda':           d.banda,
    'iluminacao':      d.iluminacao,
    'cenario':         d.cenario,
    'buque':           d.buque,
    'obs-extras':      d.obs_extras,
  };

  Object.entries(mapa).forEach(([id, valor]) => setVal(id, valor));
  atualizarLinkWhats();
}

/* Mostra/atualiza o botão de abrir a conversa no WhatsApp a partir do celular */
function atualizarLinkWhats() {
  const link = document.getElementById('link-whats');
  if (!link) return;
  const num = _waNumero(val('telefone'));   // trata estrangeiro (+) e BR (prefixa 55)
  if (num) {
    link.href = 'https://wa.me/' + num;
    link.style.display = '';
  } else {
    link.style.display = 'none';
  }
}

/* ── CONFIG POR TIPO ────────────────────────────────────────── */
function aplicarConfigTipo() {
  const c = CFG_TIPO[tipoAtual];
  document.getElementById('label-nomes').textContent     = c.nomes;
  document.getElementById('label-lembranca').textContent = c.lembranca;
  tog('q-origem',       c.origem);
  tog('q-cerimonial',   c.cerimonial);
  tog('q-altar',        c.altar);
  tog('q-welcome',      c.welcome);
  tog('q-buque',        c.buque);
  tog('q-banda',        c.banda);
  tog('q-familia',      c.familia);
  tog('q-tema-corp',    tipoAtual === 'corporativo');
  tog('q-aniver',       tipoAtual === 'aniversario');
  tog('q-mae-batizado', tipoAtual === 'batizado');
  if (tipoAtual !== 'aniversario') {
    document.querySelector('.q-mae-aniver').classList.add('hidden');
  }

  const abaCer = document.getElementById('aba-cerimonia');
  const cardCer = document.getElementById('card-orc-cerimonia');
  if (c.cerimonia) {
    abaCer.classList.remove('hidden');
    if (cardCer) cardCer.style.display = '';
  } else {
    abaCer.classList.add('hidden');
    if (cardCer) cardCer.style.display = 'none';
  }
}

/* ── SALVAR CAMPO INDIVIDUAL (auto-save no onchange) ──────── */
let _saveTimer = {};

async function salvarCampo(chave) {
  if (!eventoAtual) return;

  // Mapeia id do input → chave do banco
  const mapaInput = {
    'nomes':          'nomes',
    'origem':         'origem',
    'local_evento':   'local_evento',
    'data_evento':    'data_evento',
    'horario':        'horario',
    'num_convidados': 'num_convidados',
    'cerimonial':     'cerimonial',
    'estilo':         'estilo',
    'paleta':         'paleta',
    'tema_corp':      'tema_corp',
    'budget_cliente': 'budget_cliente',
    'obs_geral':      'obs_geral',
    'notas_internas': 'notas_internas',
  };

  const inputId = Object.keys(mapaInput).find(k => mapaInput[k] === chave) || chave;

  // Pega valor do elemento correto pelo id do input HTML
  const elId = {
    'nomes':          'nomes',
    'telefone':       'telefone',
    'origem':         'origem',
    'local_evento':   'local',
    'data_evento':    'data',
    'horario':        'horario',
    'num_convidados': 'pessoas',
    'cerimonial':     'cerimonial',
    'estilo':         'estilo',
    'paleta':         'paleta',
    'tema_corp':      'tema-corp',
    'budget_cliente': 'budget-cliente',
    'obs_geral':      'obs-geral',
    'notas_internas': 'notas-internas',
    'mesmo_end':      'mesmo-end',
    'ambientes':      'ambientes',
    'loc_cadeiras':   'loc-cadeiras',
    'flores_caminho': 'flores-caminho',
    'altar_estilo':   'altar-estilo',
    'altar_estrutura':'altar-estrutura',
    'welcome':        'welcome',
    'obs_cerimonia':  'obs-cerimonia',
    'loc_mesas':      'loc-mesas',
    'mesa_posta':     'mesa-posta',
    'arranjo_conv':   'arranjo-conv',
    'mesa_familia':   'mesa-familia',
    'arranjo_familia':'arranjo-familia',
    'obs_conv':       'obs-conv',
    'bolo_junto':     'bolo-junto',
    'bolo_tam':       'bolo-tam',
    'qtd_doces':      'qtd-doces',
    'lembranca':      'lembranca',
    'lembranca_area': 'lembranca-area',
    'obs_doces':      'obs-doces',
    'buffet_tipo':    'buffet-tipo',
    'buffet_mesas':   'buffet-mesas',
    'bar':            'bar',
    'obs_buffet':     'obs-buffet',
    'lounge':         'lounge',
    'banda':          'banda',
    'iluminacao':     'iluminacao',
    'cenario':        'cenario',
    'buque':          'buque',
    'obs_extras':     'obs-extras',
    'aniver_idade':   'aniver-idade',
  }[chave] || chave;

  const valor = val(elId) || null;

  // Debounce de 800ms para não salvar a cada tecla
  clearTimeout(_saveTimer[chave]);
  _saveTimer[chave] = setTimeout(async () => {
    const update = { [chave]: valor };

    // Atualiza nome no header se for o campo nomes
    if (chave === 'nomes') {
      document.getElementById('evento-nome-header').value = valor || '';
    }

    const { error } = await sb
      .from('events')
      .update(update)
      .eq('id', eventoAtual.id);

    if (!error) {
      eventoAtual[chave] = valor;
      toast('Salvo ✓');
    } else {
      toast('Erro ao salvar.', 'erro');
    }
  }, 800);
}

/* Renomeia o evento direto pelo título do topo (o nome que nomeia os arquivos).
   Mantém a aba Geral em sincronia. */
async function renomearEvento(valor) {
  if (!eventoAtual) return;
  const nome = (valor || '').trim();

  // Reflete no campo da aba Geral, para não ficar desencontrado
  const inpGeral = document.getElementById('nomes');
  if (inpGeral) inpGeral.value = nome;

  const { error } = await sb
    .from('events')
    .update({ nomes: nome || null })
    .eq('id', eventoAtual.id);

  if (error) { toast('Erro ao salvar.', 'erro'); return; }
  eventoAtual.nomes = nome || null;
  toast('Nome do evento salvo ✓');
}

async function salvarCampoMae() {
  if (!eventoAtual) return;
  const v = tipoAtual === 'batizado' ? val('mae-batizado')
          : tipoAtual === 'aniversario' ? val('mae-aniver')
          : null;
  const { error } = await sb
    .from('events')
    .update({ mae_responsavel: v || null })
    .eq('id', eventoAtual.id);
  if (!error) { eventoAtual.mae_responsavel = v; toast('Salvo ✓'); }
  else toast('Erro ao salvar.', 'erro');
}

async function salvarStatus() {
  if (!eventoAtual) return;
  const novoStatus = document.getElementById('status-select').value;
  const { error } = await sb
    .from('events')
    .update({ status: novoStatus })
    .eq('id', eventoAtual.id);
  if (!error) { eventoAtual.status = novoStatus; toast('Status atualizado ✓'); }
  else toast('Erro ao salvar status.', 'erro');
}

/* Salva em PDF o conteúdo de uma aba (Orçamento, Controle interno, Pagamento).
   Clona a aba, vira os campos em texto, tira botões, e imprime com o estilo do painel. */
function imprimirAba(pagId, titulo) {
  const pag = document.getElementById(pagId);
  if (!pag) { toast('Nada para imprimir.', 'erro'); return; }
  const nome = (eventoAtual && eventoAtual.nomes) ? eventoAtual.nomes : '';
  const clone = pag.cloneNode(true);

  // remove tudo que é interação/controle
  clone.querySelectorAll('button, .bloco-handle, .add-btn, .add-pgto, .rm-btn, .acoes-wrap, .desc-format-bar, .forn-link-abrir, .ds-ui, .recibo-btn, .orc-dica, .desc-dica-mini')
       .forEach(e => e.remove());

  // transforma inputs/selects/textareas em texto (pra não imprimir como formulário)
  clone.querySelectorAll('input, select, textarea').forEach(f => {
    let v = f.value || '';
    if (f.tagName === 'SELECT' && f.selectedIndex >= 0) v = f.options[f.selectedIndex].text;
    const span = document.createElement('span');
    span.className = 'pdf-field';
    span.textContent = v;
    f.replaceWith(span);
  });

  const win = window.open('', '_blank');
  win.document.write(
    '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>' + titulo + ' — ' + nome + '</title>' +
    '<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;600;700&family=Jost:wght@300;400;500&display=swap" rel="stylesheet">' +
    '<link rel="stylesheet" href="/css/style.css">' +
    '<style>' +
      '*{-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
      'body{background:#fff;padding:24px 28px;font-family:\'Jost\',sans-serif;color:#2c2c2c;}' +
      '.pdf-cab{border-bottom:2px solid #3d5a47;padding-bottom:10px;margin-bottom:18px;}' +
      '.pdf-cab h1{font-family:\'Cormorant Garamond\',serif;color:#3d5a47;font-size:24px;font-weight:700;}' +
      '.pdf-cab .pdf-sub{font-size:12px;color:#888;margin-top:2px;}' +
      '.pdf-field{display:inline-block;min-height:1em;}' +
      '.item-row{align-items:center;}' +
      '@page{size:A4 portrait;margin:12mm;}' +
    '</style></head>' +
    '<body><div class="pdf-cab"><h1>' + titulo + '</h1><div class="pdf-sub">' + nome + '</div></div>' +
    clone.innerHTML + '</body></html>'
  );
  win.document.close();
  win.addEventListener('load', function () { win.focus(); win.print(); });
}
