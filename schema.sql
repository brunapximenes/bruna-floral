-- ============================================================
-- schema.sql — Banco de dados Bruna Ximenes
-- Rodar no SQL Editor do Supabase
-- ============================================================

-- Habilitar extensão UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- TABELA PRINCIPAL: events
-- ============================================================
CREATE TABLE events (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  status           TEXT NOT NULL DEFAULT 'novo'
                   CHECK (status IN ('novo','em_analise','orcamento_enviado','fechado','cancelado')),

  -- Dados gerais
  tipo_evento      TEXT NOT NULL DEFAULT 'casamento'
                   CHECK (tipo_evento IN ('casamento','aniversario','batizado','corporativo')),
  nomes            TEXT,
  origem           TEXT,
  local_evento     TEXT,
  data_evento      DATE,
  horario          TIME,
  num_convidados   INTEGER,
  cerimonial       TEXT,
  estilo           TEXT,
  paleta           TEXT,
  budget_cliente   TEXT,
  obs_geral        TEXT,
  notas_internas   TEXT,

  -- Específicos por tipo
  aniver_idade     INTEGER,
  mae_responsavel  TEXT,
  tema_corp        TEXT,

  -- Cerimônia
  mesmo_end        TEXT,
  ambientes        TEXT,
  loc_cadeiras     TEXT,
  flores_caminho   TEXT,
  altar_estilo     TEXT,
  altar_estrutura  TEXT,
  welcome          TEXT,
  obs_cerimonia    TEXT,

  -- Convidados
  loc_mesas        TEXT,
  mesa_posta       TEXT,
  arranjo_conv     TEXT,
  mesa_familia     TEXT,
  arranjo_familia  TEXT,
  obs_conv         TEXT,

  -- Bolo e doces
  bolo_junto       TEXT,
  bolo_tam         TEXT,
  qtd_doces        INTEGER,
  lembranca        TEXT,
  lembranca_area   TEXT,
  obs_doces        TEXT,

  -- Buffet
  buffet_tipo      TEXT,
  buffet_mesas     TEXT,
  bar              TEXT,
  obs_buffet       TEXT,

  -- Demais áreas
  lounge           TEXT,
  banda            TEXT,
  iluminacao       TEXT,
  cenario          TEXT,
  buque            TEXT,
  obs_extras       TEXT
);

-- Trigger: atualiza updated_at automaticamente
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER events_updated_at
  BEFORE UPDATE ON events
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Índices
CREATE INDEX idx_events_status      ON events (status);
CREATE INDEX idx_events_tipo        ON events (tipo_evento);
CREATE INDEX idx_events_data        ON events (data_evento);
CREATE INDEX idx_events_created_at  ON events (created_at DESC);

-- ============================================================
-- TABELA: budget_items (itens do orçamento de venda)
-- ============================================================
CREATE TABLE budget_items (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_id    UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  secao       TEXT NOT NULL CHECK (secao IN ('cerimonia','recepcao','outros')),
  descricao   TEXT NOT NULL DEFAULT '',
  qtd         NUMERIC(10,2) NOT NULL DEFAULT 1,
  valor_venda NUMERIC(12,2) NOT NULL DEFAULT 0,
  ordem       INTEGER DEFAULT 0
);

CREATE INDEX idx_budget_items_event ON budget_items (event_id);

-- ============================================================
-- TABELA: internal_costs (controle interno de custos)
-- ============================================================
CREATE TABLE internal_costs (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_id   UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  tipo       TEXT NOT NULL CHECK (tipo IN ('flores','mobilia','materiais','equipe')),
  nome       TEXT NOT NULL DEFAULT '',
  funcao     TEXT,
  valor      NUMERIC(12,2) NOT NULL DEFAULT 0,
  ordem      INTEGER DEFAULT 0
);

CREATE INDEX idx_internal_costs_event ON internal_costs (event_id);

-- Campos extras do controle interno (adicionados depois da criação da tabela):
--   qtd        → quantidade (multiplica o valor)
--   pagamentos → lista de pagamentos feitos a este fornecedor (JSON)
--   link       → link do pedido que o fornecedor enviou
--   arquivo    → URL (Storage) do PDF do pedido, quando o fornecedor manda arquivo em vez de link
ALTER TABLE internal_costs ADD COLUMN IF NOT EXISTS qtd        NUMERIC(12,2) NOT NULL DEFAULT 1;
ALTER TABLE internal_costs ADD COLUMN IF NOT EXISTS pagamentos JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE internal_costs ADD COLUMN IF NOT EXISTS link       TEXT;
ALTER TABLE internal_costs ADD COLUMN IF NOT EXISTS arquivo    TEXT;

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================

ALTER TABLE events         ENABLE ROW LEVEL SECURITY;
ALTER TABLE budget_items   ENABLE ROW LEVEL SECURITY;
ALTER TABLE internal_costs ENABLE ROW LEVEL SECURITY;

-- Qualquer pessoa (anônima) pode INSERIR eventos (formulário público)
CREATE POLICY "anon_insert_events"
  ON events FOR INSERT
  TO anon
  WITH CHECK (true);

-- Somente usuário autenticado (Bruna) pode ver e editar tudo
CREATE POLICY "auth_all_events"
  ON events FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "auth_all_budget"
  ON budget_items FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "auth_all_internal"
  ON internal_costs FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ============================================================
-- Página de anotações livre por evento
-- ============================================================
ALTER TABLE events ADD COLUMN IF NOT EXISTS anotacoes_pag text;

-- Personalização da página pública de confirmação (RSVP), por evento:
-- foto do convite (URL no Storage) e cores (#hex) de fundo, texto e botões.
-- Vazio = usa o padrão do painel.
ALTER TABLE events ADD COLUMN IF NOT EXISTS confirmar_img        text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS confirmar_bg         text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS confirmar_cor_texto  text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS confirmar_cor_botao  text;

-- Código curto para o link de confirmação: /c/<codigo>
ALTER TABLE events ADD COLUMN IF NOT EXISTS confirmar_code text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_events_confirmar_code
  ON events(confirmar_code) WHERE confirmar_code IS NOT NULL;

-- Funções (SECURITY DEFINER) que entregam SÓ os dados públicos da confirmação
-- para o anônimo (por código curto ou por id), sem expor o resto do evento.
CREATE OR REPLACE FUNCTION get_confirmacao_code(p_code text)
RETURNS TABLE(id uuid, nomes text, tipo_evento text, data_evento date,
              confirmar_img text, confirmar_bg text, confirmar_cor_texto text, confirmar_cor_botao text)
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT id, nomes, tipo_evento, data_evento, confirmar_img, confirmar_bg,
         confirmar_cor_texto, confirmar_cor_botao
  FROM events WHERE confirmar_code = p_code;
$$;
CREATE OR REPLACE FUNCTION get_confirmacao(p_event uuid)
RETURNS TABLE(id uuid, nomes text, tipo_evento text, data_evento date,
              confirmar_img text, confirmar_bg text, confirmar_cor_texto text, confirmar_cor_botao text)
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT id, nomes, tipo_evento, data_evento, confirmar_img, confirmar_bg,
         confirmar_cor_texto, confirmar_cor_botao
  FROM events WHERE id = p_event;
$$;
REVOKE ALL ON FUNCTION get_confirmacao_code(text) FROM public;
REVOKE ALL ON FUNCTION get_confirmacao(uuid)      FROM public;
GRANT EXECUTE ON FUNCTION get_confirmacao_code(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_confirmacao(uuid)      TO anon, authenticated;

-- ============================================================
-- TABELA: guests (lista de convidados + confirmação RSVP)
-- O convidado confirma presença pelo link público (confirmar.html):
-- anon só pode INSERIR (não lê a lista). Bruna (auth) gerencia tudo.
-- ============================================================
CREATE TABLE guests (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_id     UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  nome         TEXT NOT NULL DEFAULT '',
  telefone     TEXT,
  status       TEXT NOT NULL DEFAULT 'pendente'
               CHECK (status IN ('confirmado','recusado','pendente')),
  adultos      INTEGER NOT NULL DEFAULT 0,   -- acompanhantes adultos (além do principal)
  criancas     INTEGER NOT NULL DEFAULT 0,
  mensagem     TEXT,
  confirmed_at TIMESTAMPTZ,
  ordem        INTEGER DEFAULT 0,
  -- Informados na confirmação: { adultos: [nomes], criancas: [{nome, idade}] }
  acompanhantes JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX idx_guests_event ON guests (event_id);

ALTER TABLE guests ENABLE ROW LEVEL SECURITY;

-- Convidado anônimo só INSERE a própria confirmação (não pode ler a lista)
GRANT INSERT ON TABLE guests TO anon;
CREATE POLICY "anon_insert_guests"
  ON guests FOR INSERT
  TO anon
  WITH CHECK (true);

-- Bruna (autenticada) gerencia tudo
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE guests TO authenticated;
CREATE POLICY "auth_all_guests"
  ON guests FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ============================================================
-- TABELA: logistica (planejamento de logística dos eventos)
-- Documento único (id='geral') em JSON: eventos da semana, equipe
-- (lista de nomes), agenda dia a dia (dias[].itens[] = horário,
-- pessoa, atividade, evento) e observações gerais.
-- Só a Bruna (autenticada) acessa.
-- ============================================================
CREATE TABLE IF NOT EXISTS logistica (
  id         text PRIMARY KEY DEFAULT 'geral',
  data       jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE logistica ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE logistica TO authenticated;
CREATE POLICY auth_all_logistica ON logistica FOR ALL TO authenticated USING (true) WITH CHECK (true);
