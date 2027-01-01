/* ============================================================
   painel-lista.js — Lista de eventos com filtros
   ============================================================ */

let todosEventos = [];

/* Copia o link público do questionário para enviar aos clientes */
function copiarLinkQuestionario() {
  const url = 'https://bruna-floral.vercel.app/questionario';
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url)
      .then(() => toast('Link do questionário copiado ✓ Envie ao cliente pelo WhatsApp.'))
      .catch(() => prompt('Copie o link do questionário:', url));
  } else {
    prompt('Copie o link do questionário:', url);
  }
}

async function carregarLista() {
  const container = document.getElementById('lista-eventos');
  container.innerHTML = '<p style="color:var(--texto2);padding:20px 0">Carregando eventos...</p>';

  // Tenta carregar; se falhar, costuma ser o token do login vencido (não o banco
  // pausado). Então renova a sessão e tenta de novo, algumas vezes.
  let data = null, error = null;
  for (let tent = 0; tent < 3; tent++) {
    const r = await sb
      .from('events')
      .select('id, nomes, telefone, tipo_evento, data_evento, status, created_at, num_convidados, local_evento')
      .neq('status', 'arquivado')
      .order('created_at', { ascending: false });
    data = r.data; error = r.error;
    if (!error && data) break;
    await garantirSessao();                          // renova o login
    await new Promise(res => setTimeout(res, 500));
  }

  if (error || !data) {
    // É sessão expirada (token) ou banco fora do ar? Mostra a mensagem certa.
    let temSessao = false;
    try { const s = await sb.auth.getSession(); temSessao = !!(s && s.data && s.data.session); } catch (_) {}

    container.innerHTML = temSessao ? `
      <div style="background:#fff;border:1px solid #f3d0cd;border-radius:10px;padding:24px 20px;max-width:480px;">
        <p style="font-weight:500;color:#b8706a;margin-bottom:8px;">Não foi possível carregar os eventos</p>
        <p style="font-size:13px;color:#888;line-height:1.6;margin-bottom:16px;">
          O servidor pode estar reativando. Aguarde alguns segundos e clique em "Tentar novamente".
        </p>
        <button onclick="carregarLista()"
          style="background:#3d5a47;color:#fff;border:none;padding:9px 20px;border-radius:8px;cursor:pointer;font-family:'Jost',sans-serif;font-size:13px;">
          Tentar novamente
        </button>
      </div>` : `
      <div style="background:#fff;border:1px solid #f3d0cd;border-radius:10px;padding:24px 20px;max-width:480px;">
        <p style="font-weight:500;color:#b8706a;margin-bottom:8px;">Sua sessão expirou</p>
        <p style="font-size:13px;color:#888;line-height:1.6;margin-bottom:16px;">
          Por segurança, o login expira de tempos em tempos. É só entrar de novo — seus dados estão todos salvos.
        </p>
        <button onclick="location.reload()"
          style="background:#3d5a47;color:#fff;border:none;padding:9px 20px;border-radius:8px;cursor:pointer;font-family:'Jost',sans-serif;font-size:13px;">
          Entrar novamente
        </button>
      </div>`;
    return;
  }

  todosEventos = data || [];
  renderLista(todosEventos);
  renderAgenda();
}

/* tira acentos e deixa minúsculo, para a busca ignorar acentuação */
function _semAcento(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function filtrar() {
  const busca  = _semAcento(document.getElementById('f-busca').value);
  const status = document.getElementById('f-status').value;
  const tipo   = document.getElementById('f-tipo').value;

  const filtrados = todosEventos.filter(e => {
    const matchBusca  = !busca  || _semAcento(e.nomes).includes(busca);
    const matchStatus = !status || e.status === status;
    const matchTipo   = !tipo   || e.tipo_evento === tipo;
    return matchBusca && matchStatus && matchTipo;
  });

  renderLista(filtrados);
}

function renderLista(eventos) {
  const container = document.getElementById('lista-eventos');

  if (!eventos.length) {
    container.innerHTML = `
      <div class="lista-vazia">
        <div class="icon">🌸</div>
        <p>Nenhum evento encontrado.</p>
      </div>`;
    return;
  }

  container.innerHTML = eventos.map(e => {
    const badgeCls   = STATUS_BADGE[e.status]  || 'badge-novo';
    const labelStatus = STATUS_LABELS[e.status] || e.status;
    const labelTipo   = TIPO_LABELS[e.tipo_evento] || e.tipo_evento;
    const dataEvento  = e.data_evento ? `📅 ${fmtData(e.data_evento)}` : '';
    const convidados  = e.num_convidados ? `👥 ${e.num_convidados} pessoas` : '';
    const local       = e.local_evento ? `📍 ${e.local_evento}` : '';
    const chegou      = `Recebido em ${fmtData(e.created_at.split('T')[0])}`;
    const telWa       = _waNumero(e.telefone);   // estrangeiro (+) ou BR (prefixa 55)
    const telefone    = telWa
      ? `<a href="https://wa.me/${telWa}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:#25a15a;text-decoration:none;">📱 ${e.telefone}</a>`
      : (e.telefone ? `📱 ${e.telefone}` : '');

    return `
      <div class="evento-card" onclick="abrirEvento('${e.id}')">
        <div class="evento-card-info">
          <div class="evento-card-nome">${e.nomes || '(sem nome)'}</div>
          <div class="evento-card-meta">
            <span class="evento-card-tipo">${labelTipo}</span>
            ${telefone ? `<span>${telefone}</span>` : ''}
            ${dataEvento ? `<span>${dataEvento}</span>` : ''}
            ${convidados ? `<span>${convidados}</span>` : ''}
            ${local ? `<span>${local}</span>` : ''}
            <span style="margin-left:auto;opacity:.6">${chegou}</span>
          </div>
        </div>
        ${_selectStatus(e)}
      </div>`;
  }).join('');
}

/* Selo de status como seletor — muda direto na lista */
function _selectStatus(e) {
  const badgeCls = STATUS_BADGE[e.status] || 'badge-novo';
  const opts = Object.keys(STATUS_LABELS).map(k =>
    `<option value="${k}" ${e.status === k ? 'selected' : ''}>${STATUS_LABELS[k]}</option>`).join('');
  return `<select class="badge-select ${badgeCls}" title="Mudar status"
    onclick="event.stopPropagation()"
    onchange="event.stopPropagation();mudarStatusLista('${e.id}',this.value,this)">${opts}</select>`;
}

async function mudarStatusLista(id, novo, el) {
  const { error } = await sb.from('events').update({ status: novo }).eq('id', id);
  if (error) { toast('Erro ao mudar status.', 'erro'); return; }
  const ev = todosEventos.find(x => x.id === id);
  if (ev) ev.status = novo;
  el.className = 'badge-select ' + (STATUS_BADGE[novo] || 'badge-novo');
  renderAgenda();   // atualiza o calendário se virou/deixou de ser "fechado"
  toast('Status atualizado ✓');
}

/* ── CALENDÁRIO ANUAL (agenda) — marca os pedidos fechados ──── */
let _agendaAno = new Date().getFullYear();
let _agendaFechados = {};

function renderAgenda() {
  const cont = document.getElementById('agenda-cal');
  if (!cont) return;
  const anoEl = document.getElementById('agenda-ano');
  if (anoEl) anoEl.textContent = _agendaAno;

  _agendaFechados = {};
  (todosEventos || []).forEach(e => {
    if ((e.status === 'fechado' || e.status === 'concluido') && e.data_evento) {
      const p = e.data_evento.split('-').map(Number);
      if (p[0] === _agendaAno) {
        const k = p[1] + '-' + p[2];
        (_agendaFechados[k] = _agendaFechados[k] || []).push({ id: e.id, nomes: e.nomes || 'Evento', status: e.status });
      }
    }
  });

  const meses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  let html = '';
  for (let mes = 1; mes <= 12; mes++) {
    const primeiro = new Date(_agendaAno, mes - 1, 1).getDay();
    const nDias = new Date(_agendaAno, mes, 0).getDate();
    let dias = '';
    for (let i = 0; i < primeiro; i++) dias += '<span class="mini-dia"></span>';
    for (let d = 1; d <= nDias; d++) {
      const k = mes + '-' + d;
      if (_agendaFechados[k]) {
        const arr = _agendaFechados[k];
        const nomes = arr.map(x => x.nomes).join(', ').replace(/"/g, "'");
        // dia com algum "fechado" usa a marca rosa; só concluídos usa a marca teal
        const cls = arr.some(x => x.status === 'fechado') ? 'fechado' : 'concluido';
        dias += `<span class="mini-dia ${cls}" title="${nomes}" onclick="abrirDiaAgenda('${k}')">${d}</span>`;
      } else {
        dias += `<span class="mini-dia">${d}</span>`;
      }
    }
    html += `<div class="mini-mes"><div class="mini-mes-tit">${meses[mes - 1]}</div><div class="mini-dias">${dias}</div></div>`;
  }
  cont.innerHTML = html;
}

function mudarAnoAgenda(delta) { _agendaAno += delta; renderAgenda(); }

function abrirDiaAgenda(key) {
  const lista = _agendaFechados[key] || [];
  if (!lista.length) return;
  const [m, d] = key.split('-');
  document.getElementById('agenda-pop-tit').textContent = 'Pedidos em ' + d + '/' + m + '/' + _agendaAno;
  document.getElementById('agenda-pop-lista').innerHTML = lista.map(ev =>
    `<div class="agenda-pop-item"><span>${ev.nomes}</span>` +
    `<button onclick="fecharAgendaPop();abrirEvento('${ev.id}')">Abrir</button></div>`).join('');
  document.getElementById('agenda-pop').style.display = 'flex';
}

function fecharAgendaPop() {
  const p = document.getElementById('agenda-pop');
  if (p) p.style.display = 'none';
}

/* ── Novo evento: pergunta o nome e o tipo antes de criar ──── */
function novoEvento() {
  const nome = document.getElementById('ne-nome');
  const tipo = document.getElementById('ne-tipo');
  if (nome) nome.value = '';
  if (tipo) tipo.value = 'casamento';
  // limpa também os campos opcionais, para não carregar valores de uma criação anterior
  ['ne-data', 'ne-local', 'ne-convidados', 'ne-telefone'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  _neAtualizaDica();
  const pop = document.getElementById('novo-evento-pop');
  if (pop) pop.style.display = 'flex';
  if (nome) setTimeout(() => nome.focus(), 50);
}

function fecharNovoEvento() {
  const pop = document.getElementById('novo-evento-pop');
  if (pop) pop.style.display = 'none';
}

/* Ajusta o placeholder do nome conforme o tipo (casal, aniversariante…)
   e lembra para que serve esse nome. */
function _neAtualizaDica() {
  const tipo = document.getElementById('ne-tipo');
  const dica = document.getElementById('ne-dica');
  const inp  = document.getElementById('ne-nome');
  if (!tipo) return;
  const cfg = (typeof CFG_TIPO !== 'undefined' && CFG_TIPO[tipo.value]) ? CFG_TIPO[tipo.value] : null;
  if (inp) inp.placeholder = cfg ? cfg.nomes : 'Nome do evento';
  if (dica) dica.textContent = 'Esse nome aparece no topo do evento e nomeia os arquivos gerados — dá para editar depois.';
}

async function criarNovoEvento() {
  const nome = (document.getElementById('ne-nome').value || '').trim();
  const tipo = document.getElementById('ne-tipo').value || 'casamento';
  if (!nome) { toast('Escreva o nome do evento.', 'erro'); document.getElementById('ne-nome').focus(); return; }

  const btn = document.getElementById('ne-criar');
  if (btn) { btn.disabled = true; btn.textContent = 'Criando...'; }

  // Campos opcionais: só entram no registro quando preenchidos (senão ficam nulos)
  const registro = { tipo_evento: tipo, status: 'novo', nomes: nome };
  const data_evento  = (document.getElementById('ne-data').value || '').trim();
  const local_evento = (document.getElementById('ne-local').value || '').trim();
  const convidados   = (document.getElementById('ne-convidados').value || '').trim();
  const telefone     = (document.getElementById('ne-telefone').value || '').trim();
  if (data_evento)  registro.data_evento   = data_evento;
  if (local_evento) registro.local_evento  = local_evento;
  if (convidados)   registro.num_convidados = parseInt(convidados, 10);
  if (telefone)     registro.telefone      = telefone;

  const { data, error } = await sb
    .from('events')
    .insert([registro])
    .select()
    .single();

  if (btn) { btn.disabled = false; btn.textContent = 'Criar evento'; }
  if (error) { toast('Erro ao criar evento.', 'erro'); return; }

  fecharNovoEvento();
  await carregarLista();
  abrirEvento(data.id);
}
