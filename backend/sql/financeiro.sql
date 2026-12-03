-- ===================== KPIs =====================

--QUERY: kpis
SELECT
    COALESCE(SUM(CASE WHEN tipo_transacao = 'Credito'
                AND status_transacao IN ('Confirmada', 'Paga')
                THEN valor_total_transacao ELSE 0 END), 0) AS receita,
    COALESCE(SUM(CASE WHEN tipo_transacao = 'Debito'
                AND status_transacao IN ('Confirmada', 'Paga')
                THEN valor_total_transacao ELSE 0 END), 0) AS despesas,
    COALESCE(SUM(CASE WHEN tipo_transacao = 'Credito'
                AND status_transacao = 'Prevista'
                THEN valor_total_transacao ELSE 0 END), 0) AS valor_inadimplente,
    COUNT(CASE WHEN tipo_transacao = 'Credito'
               AND status_transacao = 'Prevista' THEN 1 END)      AS qtd_inadimplente,
    NULLIF(COUNT(CASE WHEN tipo_transacao = 'Credito' THEN 1 END), 0) AS total_creditos
FROM financeiro.fato_transacao_financeira tf
LEFT JOIN geral.dim_tempo t ON tf.fk_data_pagamento = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s);

-- ===================== GRÁFICOS =====================

--QUERY: receita_vs_despesa_mensal
SELECT
    t.ano,
    t.mes,
    t.nome_mes,
    COALESCE(SUM(CASE WHEN tf.tipo_transacao = 'Credito'
                THEN tf.valor_total_transacao ELSE 0 END), 0) AS receita,
    COALESCE(SUM(CASE WHEN tf.tipo_transacao = 'Debito'
                THEN tf.valor_total_transacao ELSE 0 END), 0) AS despesas
FROM financeiro.fato_transacao_financeira tf
JOIN geral.dim_tempo t ON tf.fk_data_pagamento = t.id_tempo
WHERE tf.status_transacao IN ('Confirmada', 'Paga')
  AND (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY t.ano, t.mes, t.nome_mes
ORDER BY t.ano, t.mes;

--QUERY: mix_forma_pagamento
SELECT
    fp.forma_pagamento,
    COUNT(*) AS qtd_transacoes,
    SUM(v.valor_total) AS faturamento
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN financeiro.dim_forma_pagamento fp ON v.fk_forma_pagamento = fp.id_forma_pagamento
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY fp.forma_pagamento
ORDER BY faturamento DESC;

-- ===================== CRUD TRANSAÇÕES =====================

--QUERY: listar_transacoes
SELECT tf.id_transacao, 
       tf.numero_transacao, 
       tf.tipo_transacao,
       tf.valor_total_transacao, 
       tf.status_transacao, 
       tf.historico,
       tf.data_hora_lancamento,
       fp.forma_pagamento,
       t.data AS data_pagamento
FROM financeiro.fato_transacao_financeira tf
LEFT JOIN financeiro.dim_forma_pagamento fp ON tf.fk_forma_pagamento = fp.id_forma_pagamento
LEFT JOIN geral.dim_tempo t ON tf.fk_data_pagamento  = t.id_tempo
ORDER BY tf.data_hora_lancamento DESC
LIMIT %s OFFSET %s;

--QUERY: total_transacoes
SELECT COUNT(*) AS total FROM financeiro.fato_transacao_financeira;

--QUERY: listar_a_receber
SELECT tf.id_transacao, 
       tf.numero_transacao, 
       tf.tipo_transacao,
       tf.valor_total_transacao,
       tf.status_transacao, 
       tf.historico, 
       tf.data_hora_lancamento,
       fp.forma_pagamento,
       t.data AS data_pagamento
FROM financeiro.fato_transacao_financeira tf
LEFT JOIN financeiro.dim_forma_pagamento fp ON tf.fk_forma_pagamento = fp.id_forma_pagamento
LEFT JOIN geral.dim_tempo t ON tf.fk_data_pagamento  = t.id_tempo
WHERE tf.tipo_transacao = 'Credito'
  AND tf.status_transacao IN ('Prevista', 'Confirmada')
ORDER BY t.data DESC, tf.id_transacao DESC
LIMIT %s OFFSET %s;

--QUERY: total_a_receber
SELECT COUNT(*) AS total
FROM financeiro.fato_transacao_financeira
WHERE tipo_transacao = 'Credito' AND status_transacao IN ('Prevista', 'Confirmada');

--QUERY: listar_a_pagar
SELECT tf.id_transacao, 
       tf.numero_transacao, 
       tf.tipo_transacao,
       tf.valor_total_transacao,
       tf.status_transacao, 
       tf.historico, 
       tf.data_hora_lancamento,
       fp.forma_pagamento,
       t.data AS data_pagamento
FROM financeiro.fato_transacao_financeira tf
LEFT JOIN financeiro.dim_forma_pagamento fp ON tf.fk_forma_pagamento = fp.id_forma_pagamento
LEFT JOIN geral.dim_tempo t                 ON tf.fk_data_pagamento  = t.id_tempo
WHERE tf.tipo_transacao = 'Debito'
  AND tf.status_transacao IN ('Prevista', 'Confirmada')
ORDER BY t.data DESC, tf.id_transacao DESC
LIMIT %s OFFSET %s;

--QUERY: total_a_pagar
SELECT COUNT(*) AS total
FROM financeiro.fato_transacao_financeira
WHERE tipo_transacao = 'Debito' AND status_transacao IN ('Prevista', 'Confirmada');

--QUERY: buscar_transacao
SELECT tf.id_transacao, 
       tf.numero_transacao, 
       tf.tipo_transacao,
       tf.valor_total_transacao, 
       tf.status_transacao, 
       tf.historico,
       tf.data_hora_lancamento, 
       tf.fk_forma_pagamento,
       fp.forma_pagamento,
       t.data AS data_pagamento
FROM financeiro.fato_transacao_financeira tf
LEFT JOIN financeiro.dim_forma_pagamento fp ON tf.fk_forma_pagamento = fp.id_forma_pagamento
LEFT JOIN geral.dim_tempo t                 ON tf.fk_data_pagamento  = t.id_tempo
WHERE tf.id_transacao = %s;

--QUERY: inserir_transacao
INSERT INTO financeiro.fato_transacao_financeira
    (numero_transacao, fk_data_pagamento, fk_forma_pagamento,
     tipo_transacao, valor_total_transacao, status_transacao, historico)
VALUES (
    %s,
    (SELECT id_tempo FROM geral.dim_tempo WHERE data = %s),
    %s, %s, %s, %s, %s
)
RETURNING id_transacao;

--QUERY: atualizar_transacao
UPDATE financeiro.fato_transacao_financeira
SET numero_transacao = %s,
    fk_data_pagamento = (SELECT id_tempo FROM geral.dim_tempo WHERE data = %s),
    fk_forma_pagamento = %s,
    tipo_transacao = %s,
    valor_total_transacao = %s,
    status_transacao = %s,
    historico = %s
WHERE id_transacao = %s
RETURNING id_transacao;

--QUERY: deletar_transacao
DELETE FROM financeiro.fato_transacao_financeira WHERE id_transacao = %s RETURNING id_transacao;

-- ===================== CRUD FORMAS DE PAGAMENTO =====================

--QUERY: listar_formas_pagamento
SELECT id_forma_pagamento, 
       forma_pagamento,
       ativo
FROM financeiro.dim_forma_pagamento
ORDER BY id_forma_pagamento DESC;

--QUERY: buscar_forma_pagamento
SELECT id_forma_pagamento, 
       forma_pagamento,
       ativo
FROM financeiro.dim_forma_pagamento
WHERE id_forma_pagamento = %s;

--QUERY: inserir_forma_pagamento
INSERT INTO financeiro.dim_forma_pagamento (forma_pagamento, ativo)
VALUES (%s, %s)
RETURNING id_forma_pagamento;

--QUERY: atualizar_forma_pagamento
UPDATE financeiro.dim_forma_pagamento
SET forma_pagamento = %s,
    ativo = %s
WHERE id_forma_pagamento = %s
RETURNING id_forma_pagamento;

--QUERY: deletar_forma_pagamento
DELETE FROM financeiro.dim_forma_pagamento WHERE id_forma_pagamento = %s RETURNING id_forma_pagamento;

-- ===================== CONTAS (painel operacional: receber e pagar) =====================
-- Conta em aberto = transação Prevista ou Confirmada. O vencimento é a data em fk_data_pagamento.
-- O custo das vendas ("CMV pedido #N") é lançamento contábil, não conta a pagar: fica de fora.

--QUERY: contas_resumo
SELECT tf.tipo_transacao,
       COUNT(*) FILTER (WHERE tf.status_transacao <> 'Paga' AND t.data < CURRENT_DATE)                                  AS vencidas_qtd,
       COALESCE(SUM(tf.valor_total_transacao) FILTER (WHERE tf.status_transacao <> 'Paga' AND t.data < CURRENT_DATE), 0) AS vencidas_valor,
       COUNT(*) FILTER (WHERE tf.status_transacao <> 'Paga' AND t.data = CURRENT_DATE)                                  AS hoje_qtd,
       COALESCE(SUM(tf.valor_total_transacao) FILTER (WHERE tf.status_transacao <> 'Paga' AND t.data = CURRENT_DATE), 0) AS hoje_valor,
       COUNT(*) FILTER (WHERE tf.status_transacao <> 'Paga' AND t.data > CURRENT_DATE AND t.data <= CURRENT_DATE + 7)   AS semana_qtd,
       COALESCE(SUM(tf.valor_total_transacao) FILTER (WHERE tf.status_transacao <> 'Paga' AND t.data > CURRENT_DATE AND t.data <= CURRENT_DATE + 7), 0) AS semana_valor,
       COUNT(*) FILTER (WHERE tf.status_transacao <> 'Paga')                          AS abertas_qtd,
       COALESCE(SUM(tf.valor_total_transacao) FILTER (WHERE tf.status_transacao <> 'Paga'), 0) AS abertas_valor,
       -- recebido / pago no mês corrente (baixas com data neste mês)
       COUNT(*) FILTER (WHERE tf.status_transacao = 'Paga')                           AS mes_qtd,
       COALESCE(SUM(tf.valor_total_transacao) FILTER (WHERE tf.status_transacao = 'Paga'), 0) AS mes_valor
FROM financeiro.fato_transacao_financeira tf
LEFT JOIN geral.dim_tempo t ON t.id_tempo = tf.fk_data_pagamento
WHERE COALESCE(tf.historico, '') NOT LIKE 'CMV pedido #%%'
  AND (tf.status_transacao IN ('Prevista', 'Confirmada')
       OR (tf.status_transacao = 'Paga' AND t.data >= date_trunc('month', CURRENT_DATE)::date AND t.data <= CURRENT_DATE))
GROUP BY tf.tipo_transacao;

--QUERY: listar_contas
-- situacao: vencidas | hoje | semana | abertas (em aberto) ou liquidadas (pagas/recebidas = extrato).
-- de/ate filtram a data (vencimento, ou data do pagamento depois da baixa).
SELECT tf.id_transacao,
       tf.numero_transacao,
       tf.tipo_transacao,
       tf.valor_total_transacao,
       tf.status_transacao,
       tf.historico,
       tf.data_hora_lancamento,
       tf.fk_forma_pagamento,
       COALESCE(tf.categoria, CASE WHEN tf.historico LIKE 'Venda pedido #%%' THEN 'Vendas' END) AS categoria,
       fp.forma_pagamento,
       t.data AS data_pagamento,
       (CURRENT_DATE - t.data) AS dias_atraso
FROM financeiro.fato_transacao_financeira tf
LEFT JOIN financeiro.dim_forma_pagamento fp ON fp.id_forma_pagamento = tf.fk_forma_pagamento
LEFT JOIN geral.dim_tempo t ON t.id_tempo = tf.fk_data_pagamento
WHERE tf.tipo_transacao = %(tipo)s
  AND COALESCE(tf.historico, '') NOT LIKE 'CMV pedido #%%'
  AND (   (%(situacao)s = 'liquidadas' AND tf.status_transacao = 'Paga')
       OR (%(situacao)s <> 'liquidadas' AND tf.status_transacao IN ('Prevista', 'Confirmada')
           AND (%(situacao)s = 'abertas'
                OR (%(situacao)s = 'vencidas' AND t.data < CURRENT_DATE)
                OR (%(situacao)s = 'hoje'     AND t.data = CURRENT_DATE)
                OR (%(situacao)s = 'semana'   AND t.data > CURRENT_DATE AND t.data <= CURRENT_DATE + 7))))
  AND (%(de)s::date IS NULL OR t.data >= %(de)s::date)
  AND (%(ate)s::date IS NULL OR t.data <= %(ate)s::date)
  AND (%(categoria)s = '' OR COALESCE(tf.categoria, CASE WHEN tf.historico LIKE 'Venda pedido #%%' THEN 'Vendas' END) = %(categoria)s)
ORDER BY CASE WHEN %(situacao)s IN ('vencidas', 'liquidadas') THEN t.data END DESC NULLS LAST,
         t.data ASC NULLS LAST, tf.id_transacao DESC
LIMIT %(limite)s OFFSET %(offset)s;

--QUERY: total_contas
SELECT COUNT(*) AS total, COALESCE(SUM(tf.valor_total_transacao), 0) AS valor
FROM financeiro.fato_transacao_financeira tf
LEFT JOIN geral.dim_tempo t ON t.id_tempo = tf.fk_data_pagamento
WHERE tf.tipo_transacao = %(tipo)s
  AND COALESCE(tf.historico, '') NOT LIKE 'CMV pedido #%%'
  AND (   (%(situacao)s = 'liquidadas' AND tf.status_transacao = 'Paga')
       OR (%(situacao)s <> 'liquidadas' AND tf.status_transacao IN ('Prevista', 'Confirmada')
           AND (%(situacao)s = 'abertas'
                OR (%(situacao)s = 'vencidas' AND t.data < CURRENT_DATE)
                OR (%(situacao)s = 'hoje'     AND t.data = CURRENT_DATE)
                OR (%(situacao)s = 'semana'   AND t.data > CURRENT_DATE AND t.data <= CURRENT_DATE + 7))))
  AND (%(de)s::date IS NULL OR t.data >= %(de)s::date)
  AND (%(ate)s::date IS NULL OR t.data <= %(ate)s::date)
  AND (%(categoria)s = '' OR COALESCE(tf.categoria, CASE WHEN tf.historico LIKE 'Venda pedido #%%' THEN 'Vendas' END) = %(categoria)s);

--QUERY: inserir_conta
-- Número da transação gerado aqui (o funcionário não precisa saber qual é o próximo).
INSERT INTO financeiro.fato_transacao_financeira
    (numero_transacao, fk_data_pagamento, fk_forma_pagamento, tipo_transacao,
     valor_total_transacao, status_transacao, historico, categoria)
VALUES ((SELECT COALESCE(MAX(numero_transacao), 0) + 1 FROM financeiro.fato_transacao_financeira),
        (SELECT id_tempo FROM geral.dim_tempo WHERE data = %s),
        %s, %s, %s, 'Prevista', %s, %s)
RETURNING id_transacao, numero_transacao;

--QUERY: baixar_conta
-- Recebida/paga: status Paga e a data passa a ser a do pagamento.
UPDATE financeiro.fato_transacao_financeira
SET status_transacao = 'Paga',
    fk_data_pagamento = (SELECT id_tempo FROM geral.dim_tempo WHERE data = %s),
    fk_forma_pagamento = COALESCE(%s, fk_forma_pagamento)
WHERE id_transacao = %s AND status_transacao IN ('Prevista', 'Confirmada')
RETURNING id_transacao;

--QUERY: cancelar_conta
UPDATE financeiro.fato_transacao_financeira
SET status_transacao = 'Cancelada'
WHERE id_transacao = %s AND status_transacao IN ('Prevista', 'Confirmada')
RETURNING id_transacao;

-- ===================== DRE (lucratividade) =====================
-- Competência: venda no dia do pedido, lançamento do financeiro na data da conta.
-- Pedido cancelado e conta cancelada ficam de fora.

--QUERY: dre_vendas
-- CMV = quantidade x custo unitário do produto (o ERP só lançou "CMV pedido #N" para parte dos pedidos).
SELECT t.ano, t.mes,
       SUM(v.valor_total)                     AS receita_produtos,
       SUM(v.quantidade * pr.custo_unitario)  AS cmv
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'
JOIN geral.dim_tempo t ON t.id_tempo = v.fk_tempo
JOIN administrativo.dim_produtos pr ON pr.id_produto = v.fk_produto
WHERE (%(ano)s::int IS NULL OR t.ano = %(ano)s::int) AND (%(mes)s::int IS NULL OR t.mes = %(mes)s::int)
GROUP BY t.ano, t.mes;

--QUERY: dre_frete
SELECT t.ano, t.mes, SUM(COALESCE(p.valor_frete, 0)) AS frete
FROM financeiro.fato_pedido p
JOIN geral.dim_tempo t ON t.id_tempo = p.fk_tempo
WHERE p.status_pedido <> 'Cancelado'
  AND (%(ano)s::int IS NULL OR t.ano = %(ano)s::int) AND (%(mes)s::int IS NULL OR t.mes = %(mes)s::int)
GROUP BY t.ano, t.mes;

--QUERY: dre_lancamentos
-- Contas lançadas pelo financeiro (não as automáticas das vendas), por categoria.
SELECT t.ano, t.mes, tf.tipo_transacao,
       COALESCE(tf.categoria, CASE tf.tipo_transacao WHEN 'Credito' THEN 'Outras receitas' ELSE 'Outras despesas' END) AS categoria,
       SUM(tf.valor_total_transacao) AS valor
FROM financeiro.fato_transacao_financeira tf
JOIN geral.dim_tempo t ON t.id_tempo = tf.fk_data_pagamento
WHERE tf.status_transacao <> 'Cancelada'
  AND COALESCE(tf.historico, '') NOT LIKE 'Venda pedido #%%'
  AND COALESCE(tf.historico, '') NOT LIKE 'CMV pedido #%%'
  -- compra de mercadoria vai para o estoque; o custo entra no DRE como CMV quando o produto é vendido
  AND COALESCE(tf.categoria, '') <> 'Compra de mercadorias'
  AND (%(ano)s::int IS NULL OR t.ano = %(ano)s::int) AND (%(mes)s::int IS NULL OR t.mes = %(mes)s::int)
GROUP BY t.ano, t.mes, tf.tipo_transacao, 4;

-- ===================== COMPRA DE MERCADORIA (conta a pagar + entrada no estoque) =====================

--QUERY: compra_produtos
SELECT id_produto, nome_produto FROM administrativo.dim_produtos WHERE id_produto = ANY(%s);

--QUERY: compra_fornecedor
SELECT nome_fornecedor FROM administrativo.dim_fornecedor WHERE id_fornecedor = %s;

--QUERY: compra_movimentacao
-- saldo_anterior/saldo_atual: o trigger trg_atualizar_saldo calcula.
INSERT INTO estoque.fato_movimentacao_estoque
    (fk_tempo, fk_produto, fk_tipo_movimentacao, fk_fornecedor, quantidade, valor_unitario, valor_total,
     saldo_anterior, saldo_atual, data_hora_movimentacao)
VALUES (%s, %s, %s, %s, %s, %s, %s, 0, 0, %s);

--QUERY: compra_conta
INSERT INTO financeiro.fato_transacao_financeira
    (numero_transacao, fk_data_pagamento, fk_forma_pagamento, tipo_transacao,
     valor_total_transacao, status_transacao, historico, categoria)
VALUES ((SELECT COALESCE(MAX(numero_transacao), 0) + 1 FROM financeiro.fato_transacao_financeira),
        %s, %s, 'Debito', %s, 'Prevista', %s, 'Compra de mercadorias')
RETURNING id_transacao, numero_transacao;
