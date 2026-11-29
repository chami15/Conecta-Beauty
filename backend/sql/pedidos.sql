-- ===================== VENDAS (operação: registrar e acompanhar pedidos) =====================

--QUERY: opcoes_clientes
SELECT c.id_cliente,
       c.nome,
       c.documento,
       l.cidade,
       l.estado
FROM administrativo.dim_clientes c
LEFT JOIN geral.dim_localizacao l ON l.id_localizacao = c.fk_localizacao
WHERE (%s = '' OR c.nome ILIKE %s OR c.documento ILIKE %s)
ORDER BY c.nome
LIMIT %s;

--QUERY: opcoes_produtos
-- Preço sugerido: o da última venda do produto ou, se nunca foi vendido, custo x 2,2
-- (margem média do ERP). Saldo: o da última movimentação de estoque.
SELECT p.id_produto,
       p.nome_produto,
       p.custo_unitario,
       COALESCE(ult.valor_unitario, ROUND(p.custo_unitario * 2.2, 2)) AS preco_sugerido,
       COALESCE(sal.saldo_atual, 0) AS saldo_atual,
       p.estoque_min
FROM administrativo.dim_produtos p
LEFT JOIN LATERAL (
    SELECT v.valor_unitario FROM financeiro.fato_venda v
    WHERE v.fk_produto = p.id_produto ORDER BY v.data_hora_venda DESC, v.id_venda DESC LIMIT 1
) ult ON TRUE
LEFT JOIN LATERAL (
    SELECT m.saldo_atual FROM estoque.fato_movimentacao_estoque m
    WHERE m.fk_produto = p.id_produto ORDER BY m.id_movimentacao DESC LIMIT 1
) sal ON TRUE
WHERE p.ativo = TRUE
  AND (%s = '' OR p.nome_produto ILIKE %s)
ORDER BY p.nome_produto
LIMIT %s;

--QUERY: listar_pedidos
SELECT p.numero_pedido,
       p.data_hora_pedido,
       c.nome AS cliente,
       cv.canal_venda,
       fp.forma_pagamento,
       p.qtd_itens,
       p.valor_total,
       p.valor_frete,
       p.status_pedido
FROM financeiro.fato_pedido p
JOIN administrativo.dim_clientes c ON c.id_cliente = p.fk_cliente
JOIN administrativo.dim_canal_venda cv ON cv.id_canal_venda = p.fk_canal_venda
JOIN financeiro.dim_forma_pagamento fp ON fp.id_forma_pagamento = p.fk_forma_pagamento
WHERE (%s IS NULL OR p.status_pedido = %s)
ORDER BY p.data_hora_pedido DESC, p.numero_pedido DESC
LIMIT %s OFFSET %s;

--QUERY: total_pedidos
SELECT COUNT(*) AS total
FROM financeiro.fato_pedido p
WHERE (%s IS NULL OR p.status_pedido = %s);

--QUERY: resumo_status
SELECT status_pedido, COUNT(*) AS quantidade
FROM financeiro.fato_pedido
GROUP BY status_pedido;

--QUERY: buscar_pedido
SELECT p.numero_pedido,
       p.data_hora_pedido,
       p.fk_cliente,
       c.nome AS cliente,
       p.fk_canal_venda,
       cv.canal_venda,
       p.fk_forma_pagamento,
       fp.forma_pagamento,
       p.qtd_itens,
       p.valor_total,
       p.valor_frete,
       p.status_pedido
FROM financeiro.fato_pedido p
JOIN administrativo.dim_clientes c ON c.id_cliente = p.fk_cliente
JOIN administrativo.dim_canal_venda cv ON cv.id_canal_venda = p.fk_canal_venda
JOIN financeiro.dim_forma_pagamento fp ON fp.id_forma_pagamento = p.fk_forma_pagamento
WHERE p.numero_pedido = %s;

--QUERY: itens_pedido
SELECT v.numero_item,
       v.fk_produto,
       pr.nome_produto,
       v.quantidade,
       v.valor_unitario,
       v.valor_total
FROM financeiro.fato_venda v
JOIN administrativo.dim_produtos pr ON pr.id_produto = v.fk_produto
WHERE v.numero_pedido = %s
ORDER BY v.numero_item;

--QUERY: travar_numeracao
-- Dois cadastros ao mesmo tempo não podem pegar o mesmo número de pedido.
LOCK TABLE financeiro.fato_pedido IN SHARE ROW EXCLUSIVE MODE;

--QUERY: proximo_numero_pedido
SELECT COALESCE(MAX(numero_pedido), 0) + 1 AS numero FROM financeiro.fato_pedido;

--QUERY: produtos_venda
SELECT p.id_produto,
       p.nome_produto,
       p.custo_unitario,
       COALESCE((SELECT m.saldo_atual FROM estoque.fato_movimentacao_estoque m
                 WHERE m.fk_produto = p.id_produto ORDER BY m.id_movimentacao DESC LIMIT 1), 0) AS saldo_atual
FROM administrativo.dim_produtos p
WHERE p.id_produto = ANY(%s);

--QUERY: id_tempo
SELECT id_tempo FROM geral.dim_tempo WHERE data = %s;

--QUERY: inserir_tempo
INSERT INTO geral.dim_tempo (data, dia, mes, nome_mes, trimestre, ano, dia_semana)
VALUES (%s, %s, %s, %s, %s, %s, %s)
ON CONFLICT (data) DO NOTHING;

--QUERY: tipo_movimentacao
SELECT id_tipo_movimentacao FROM estoque.dim_tipo_movimentacao WHERE tipo_movimentacao = %s;

--QUERY: inserir_pedido
INSERT INTO financeiro.fato_pedido
    (numero_pedido, fk_tempo, fk_cliente, fk_canal_venda, fk_forma_pagamento,
     qtd_itens, valor_total, valor_frete, status_pedido, data_hora_pedido)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s);

--QUERY: inserir_item
INSERT INTO financeiro.fato_venda
    (numero_pedido, numero_item, fk_tempo, fk_cliente, fk_produto, fk_canal_venda,
     fk_forma_pagamento, quantidade, valor_unitario, valor_total, data_hora_venda)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s);

--QUERY: inserir_movimentacao
-- saldo_anterior e saldo_atual são calculados pelo trigger trg_atualizar_saldo,
-- que também recusa a saída que deixaria o estoque negativo.
INSERT INTO estoque.fato_movimentacao_estoque
    (fk_tempo, fk_produto, fk_tipo_movimentacao, quantidade, valor_unitario, valor_total,
     saldo_anterior, saldo_atual, data_hora_movimentacao)
VALUES (%s, %s, %s, %s, %s, %s, 0, 0, %s);

--QUERY: inserir_transacao
INSERT INTO financeiro.fato_transacao_financeira
    (numero_transacao, fk_data_pagamento, fk_forma_pagamento, tipo_transacao,
     valor_total_transacao, status_transacao, historico, data_hora_lancamento)
VALUES ((SELECT COALESCE(MAX(numero_transacao), 0) + 1 FROM financeiro.fato_transacao_financeira),
        %s, %s, %s, %s, %s, %s, %s);

--QUERY: atualizar_status_pedido
UPDATE financeiro.fato_pedido SET status_pedido = %s WHERE numero_pedido = %s;

--QUERY: status_receita_pedido
-- A receita do pedido fica "Paga" na entrega; o custo (CMV) não muda.
UPDATE financeiro.fato_transacao_financeira
SET status_transacao = %s
WHERE historico = %s AND status_transacao <> 'Cancelada';

--QUERY: cancelar_transacoes_pedido
UPDATE financeiro.fato_transacao_financeira
SET status_transacao = 'Cancelada'
WHERE historico IN (%s, %s);
