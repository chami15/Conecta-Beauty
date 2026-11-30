-- =====================================================================================
-- Migração v3 (tela operacional): rodar UMA vez no banco que já existe (Azure).
-- Pode rodar de novo sem problema (IF EXISTS / IF NOT EXISTS).
-- Quem cria o banco do zero com tabelas.sql já recebe isso e não precisa deste arquivo.
-- =====================================================================================

-- 1) Formas de pagamento deixam de ser uma lista fixa de 6 valores: o Administrativo
--    passa a cadastrar novas (ex.: Crediário). O nome continua único.
ALTER TABLE financeiro.dim_forma_pagamento DROP CONSTRAINT IF EXISTS ck_tipo_pagamento;
ALTER TABLE financeiro.dim_forma_pagamento DROP CONSTRAINT IF EXISTS ck_tipo_pagamento_nome;
ALTER TABLE financeiro.dim_forma_pagamento
    ADD CONSTRAINT ck_tipo_pagamento_nome CHECK (length(trim(forma_pagamento)) >= 2);

-- 2) Categoria das contas lançadas pelo financeiro (folha, impostos, provisões...),
--    usada no DRE. Vendas e CMV ficam sem categoria.
ALTER TABLE financeiro.fato_transacao_financeira ADD COLUMN IF NOT EXISTS categoria VARCHAR(40);

-- 3) cubo_vendas passa a ignorar pedidos cancelados (cancelado não é faturamento).
--    Mesmas colunas de antes: o Power BI continua lendo do mesmo jeito.
DROP MATERIALIZED VIEW IF EXISTS financeiro.cubo_vendas;

CREATE MATERIALIZED VIEW financeiro.cubo_vendas AS
SELECT
    -- Dimensões temporais
    t.ano,
    t.trimestre,
    t.mes,
    t.nome_mes,
    t.dia_semana,

    -- Dimensões de produto (produto sem categoria no catálogo entra como 'Sem categoria')
    COALESCE(cat.categoria, 'Sem categoria') AS categoria,
    COALESCE(cat.subcategoria, 'Sem categoria') AS subcategoria,
    COALESCE(cat.linha_produto, 'Sem categoria') AS linha_produto,
    p.nome_produto,
    f.nome_fornecedor,

    -- Dimensões de cliente/localização (cliente sem localização, como os de Instagram e Facebook, entra como 'Não informada')
    COALESCE(loc.regiao, 'Não informada') AS regiao_cliente,
    COALESCE(loc.estado, 'Não informada') AS estado_cliente,
    COALESCE(loc.cidade, 'Não informada') AS cidade_cliente,

    -- Dimensões comerciais
    cv.canal_venda,
    cv.tipo_canal,
    fp.forma_pagamento,

    -- Métricas agregadas
    COUNT(*) AS qtd_vendas,
    COUNT(DISTINCT v.numero_pedido) AS qtd_pedidos,
    COUNT(DISTINCT v.fk_cliente) AS qtd_clientes,
    SUM(v.quantidade) AS qtd_produtos_vendidos,
    SUM(v.valor_total) AS faturamento_total,
    AVG(v.valor_unitario) AS preco_medio,

    -- KPIs calculados
    SUM(v.valor_total) / NULLIF(COUNT(DISTINCT v.numero_pedido), 0) AS ticket_medio,
    SUM(v.valor_total) / NULLIF(COUNT(DISTINCT v.fk_cliente), 0) AS faturamento_por_cliente,
    SUM(v.quantidade) / NULLIF(COUNT(DISTINCT v.numero_pedido), 0) AS itens_por_pedido

FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
JOIN administrativo.dim_produtos p ON v.fk_produto = p.id_produto
LEFT JOIN administrativo.dim_categoria_produto cat ON p.id_categoria = cat.id_categoria
JOIN administrativo.dim_fornecedor f ON p.id_fornecedor = f.id_fornecedor
JOIN administrativo.dim_clientes c ON v.fk_cliente = c.id_cliente
LEFT JOIN geral.dim_localizacao loc ON c.fk_localizacao = loc.id_localizacao
JOIN administrativo.dim_canal_venda cv ON v.fk_canal_venda = cv.id_canal_venda
JOIN financeiro.dim_forma_pagamento fp ON v.fk_forma_pagamento = fp.id_forma_pagamento

GROUP BY ROLLUP (
    t.ano, t.trimestre, t.mes, t.nome_mes, t.dia_semana,
    COALESCE(cat.categoria, 'Sem categoria'), COALESCE(cat.subcategoria, 'Sem categoria'), COALESCE(cat.linha_produto, 'Sem categoria'),
    p.nome_produto,
    f.nome_fornecedor,
    COALESCE(loc.regiao, 'Não informada'), COALESCE(loc.estado, 'Não informada'), COALESCE(loc.cidade, 'Não informada'),
    cv.canal_venda, cv.tipo_canal,
    fp.forma_pagamento
);

-- Índices para performance
CREATE INDEX idx_cubo_vendas_ano_mes ON financeiro.cubo_vendas(ano, mes);
CREATE INDEX idx_cubo_vendas_categoria ON financeiro.cubo_vendas(categoria);
CREATE INDEX idx_cubo_vendas_regiao ON financeiro.cubo_vendas(regiao_cliente);
CREATE INDEX idx_cubo_vendas_canal ON financeiro.cubo_vendas(canal_venda);
CREATE INDEX idx_cubo_vendas_fornecedor ON financeiro.cubo_vendas(nome_fornecedor);
