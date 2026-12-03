--QUERY: total_faturamento
SELECT COALESCE(SUM(v.valor_total), 0) AS total_faturamento
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s);

--QUERY: total_pedidos
-- total_pedidos = pedidos ENTREGUES (concluídos, viraram dinheiro); os outros dois para a legenda.
SELECT COUNT(DISTINCT p.numero_pedido) FILTER (WHERE p.status_pedido = 'Entregue')  AS total_pedidos,
       COUNT(DISTINCT p.numero_pedido) FILTER (WHERE p.status_pedido <> 'Cancelado') AS pedidos_validos,
       COUNT(DISTINCT p.numero_pedido)                                               AS pedidos_todos
FROM financeiro.fato_pedido p
JOIN geral.dim_tempo t ON p.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s);

--QUERY: ticket_medio
SELECT COALESCE(
    SUM(v.valor_total) / NULLIF(COUNT(DISTINCT v.numero_pedido), 0),
    0
) AS ticket_medio
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s);

--QUERY: clientes_ativos
SELECT COUNT(DISTINCT v.fk_cliente) AS clientes_ativos
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s);

--QUERY: faturamento_diario
SELECT
    t.data,
    COALESCE(SUM(v.valor_total), 0) AS faturamento
FROM geral.dim_tempo t
JOIN financeiro.fato_venda v ON v.fk_tempo = t.id_tempo
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY t.data
ORDER BY t.data;

--QUERY: pedidos_por_status
SELECT
    status_pedido,
    COUNT(*) AS quantidade
FROM financeiro.fato_pedido
JOIN geral.dim_tempo t ON financeiro.fato_pedido.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY status_pedido
ORDER BY quantidade DESC;

--QUERY: top5_produtos
SELECT
    p.nome_produto,
    SUM(v.quantidade) AS qtd_vendida,
    SUM(v.valor_total) AS faturamento
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN administrativo.dim_produtos p ON v.fk_produto = p.id_produto
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY p.nome_produto
ORDER BY faturamento DESC
LIMIT 5;

--QUERY: saude_vendas
-- Faturamento do período e do mesmo período um ano antes (sem cancelados).
SELECT
    COALESCE(SUM(v.valor_total) FILTER (WHERE t.data BETWEEN %(ini)s AND %(fim)s), 0)         AS faturamento_atual,
    COALESCE(SUM(v.valor_total) FILTER (WHERE t.data BETWEEN %(ini_ant)s AND %(fim_ant)s), 0) AS faturamento_anterior
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE t.data BETWEEN %(ini_ant)s AND %(fim)s;

--QUERY: saude_margem
-- Margem líquida do período pelo vencimento: receitas menos todas as despesas (CMV, folha, impostos...).
SELECT
    COALESCE(SUM(tf.valor_total_transacao) FILTER (WHERE tf.tipo_transacao = 'Credito'), 0) AS receitas,
    COALESCE(SUM(tf.valor_total_transacao) FILTER (WHERE tf.tipo_transacao = 'Debito'), 0)  AS despesas
FROM financeiro.fato_transacao_financeira tf
JOIN geral.dim_tempo t ON tf.fk_data_pagamento = t.id_tempo
WHERE tf.status_transacao <> 'Cancelada'
  AND t.data BETWEEN %(ini)s AND %(fim)s;

--QUERY: saude_estoque
-- Situação atual (estoque não tem período): produtos ativos no mínimo ou abaixo.
SELECT
    COUNT(*) AS total_skus,
    COUNT(CASE WHEN p.estoque_min > 0
                AND COALESCE(m.saldo_atual, 0) <= p.estoque_min
               THEN 1 END) AS skus_em_alerta
FROM administrativo.dim_produtos p
LEFT JOIN (
    SELECT DISTINCT ON (fk_produto)
        fk_produto,
        saldo_atual
    FROM estoque.fato_movimentacao_estoque
    ORDER BY fk_produto, id_movimentacao DESC
) m ON p.id_produto = m.fk_produto
WHERE p.ativo = TRUE;

--QUERY: saude_inadimplencia
-- Receitas que venceram no período (até ontem): quanto ainda não foi recebido.
SELECT
    COALESCE(SUM(tf.valor_total_transacao), 0)                                                  AS vencido_total,
    COALESCE(SUM(tf.valor_total_transacao) FILTER (WHERE tf.status_transacao <> 'Paga'), 0)     AS vencido_aberto
FROM financeiro.fato_transacao_financeira tf
JOIN geral.dim_tempo t ON tf.fk_data_pagamento = t.id_tempo
WHERE tf.tipo_transacao = 'Credito'
  AND tf.status_transacao <> 'Cancelada'
  AND t.data BETWEEN %(ini)s AND LEAST(%(fim)s, CURRENT_DATE - 1);

--QUERY: saude_logistica
-- Fretes dos pedidos do período que já terminaram: entregues no prazo / (entregues + devolvidos + extraviados).
SELECT
    COUNT(*) AS total_fretes,
    COUNT(*) FILTER (WHERE f.status_frete = 'Entregue' AND COALESCE(f.dias_atraso, 0) <= 0) AS no_prazo
FROM estoque.fato_pedido_frete f
JOIN financeiro.fato_pedido p ON p.numero_pedido = f.numero_pedido
JOIN geral.dim_tempo t ON p.fk_tempo = t.id_tempo
WHERE f.status_frete IN ('Entregue', 'Devolvido', 'Extraviado')
  AND t.data BETWEEN %(ini)s AND %(fim)s;
