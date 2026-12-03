-- ===================== VENDAS (operação: registrar e acompanhar pedidos) =====================

--QUERY: opcoes_clientes
SELECT c.id_cliente,
       c.nome,
       c.documento,
       l.cidade,
       l.estado
FROM administrativo.dim_clientes c
LEFT JOIN geral.dim_localizacao l ON l.id_localizacao = c.fk_localizacao
WHERE c.ativo
  AND (%s = '' OR c.nome ILIKE %s OR c.documento ILIKE %s)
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
-- Filtros: status, período (data do pedido), canal e busca por cliente ou número do pedido.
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
WHERE (%(status)s::text IS NULL OR p.status_pedido = %(status)s
       OR (%(status)s = 'abertos' AND p.status_pedido IN ('Pendente', 'Confirmado', 'Enviado')))
  AND (%(de)s::date IS NULL OR p.data_hora_pedido >= %(de)s::date)
  AND (%(ate)s::date IS NULL OR p.data_hora_pedido < %(ate)s::date + 1)
  AND (%(canal)s::int IS NULL OR p.fk_canal_venda = %(canal)s::int)
  AND (%(busca)s = '' OR c.nome ILIKE %(like)s OR p.numero_pedido::text = %(busca)s)
ORDER BY p.data_hora_pedido DESC, p.numero_pedido DESC
LIMIT %(limite)s OFFSET %(offset)s;

--QUERY: total_pedidos
SELECT COUNT(*) AS total
FROM financeiro.fato_pedido p
JOIN administrativo.dim_clientes c ON c.id_cliente = p.fk_cliente
WHERE (%(status)s::text IS NULL OR p.status_pedido = %(status)s
       OR (%(status)s = 'abertos' AND p.status_pedido IN ('Pendente', 'Confirmado', 'Enviado')))
  AND (%(de)s::date IS NULL OR p.data_hora_pedido >= %(de)s::date)
  AND (%(ate)s::date IS NULL OR p.data_hora_pedido < %(ate)s::date + 1)
  AND (%(canal)s::int IS NULL OR p.fk_canal_venda = %(canal)s::int)
  AND (%(busca)s = '' OR c.nome ILIKE %(like)s OR p.numero_pedido::text = %(busca)s);

--QUERY: resumo_status
-- Contagem por status com os mesmos filtros (menos o de status), para os botões de filtro.
SELECT p.status_pedido, COUNT(*) AS quantidade,
       SUM(COALESCE(p.valor_total, 0) + COALESCE(p.valor_frete, 0)) AS valor
FROM financeiro.fato_pedido p
JOIN administrativo.dim_clientes c ON c.id_cliente = p.fk_cliente
WHERE (%(de)s::date IS NULL OR p.data_hora_pedido >= %(de)s::date)
  AND (%(ate)s::date IS NULL OR p.data_hora_pedido < %(ate)s::date + 1)
  AND (%(canal)s::int IS NULL OR p.fk_canal_venda = %(canal)s::int)
  AND (%(busca)s = '' OR c.nome ILIKE %(like)s OR p.numero_pedido::text = %(busca)s)
GROUP BY p.status_pedido;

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

-- ===================== FRETE DA VENDA (cotação e acompanhamento) =====================

--QUERY: origem_padrao
-- Origem dos envios: a cidade de onde mais saíram fretes (a loja/galpão), ou São Paulo/SP.
SELECT COALESCE(
    (SELECT fk_localizacao_origem FROM estoque.fato_pedido_frete
      GROUP BY fk_localizacao_origem ORDER BY COUNT(*) DESC LIMIT 1),
    (SELECT id_localizacao FROM geral.dim_localizacao WHERE cidade = 'São Paulo' AND estado = 'SP' LIMIT 1)
) AS id_localizacao;

--QUERY: localizacoes
SELECT id_localizacao, cidade, estado, regiao FROM geral.dim_localizacao WHERE id_localizacao = ANY(%s);

--QUERY: cliente_localizacao
SELECT fk_localizacao FROM administrativo.dim_clientes WHERE id_cliente = %s;

--QUERY: transportadoras_ativas
SELECT id_transportadora, nome_transportadora, COALESCE(media_entrega, 7) AS media_entrega,
       COALESCE(frete_kg_base, 0) AS frete_kg_base, COALESCE(adicional_volume, 0) AS adicional_volume
FROM estoque.dim_transportadora
WHERE ativo = TRUE
ORDER BY nome_transportadora;

--QUERY: produtos_frete
SELECT id_produto, peso_kg, altura_cm, largura_cm, profundidade_cm
FROM administrativo.dim_produtos WHERE id_produto = ANY(%s);

--QUERY: inserir_frete_pedido
INSERT INTO estoque.fato_pedido_frete
    (numero_pedido, fk_tempo_envio, fk_tempo_entrega, fk_transportadora, fk_localizacao_origem,
     fk_localizacao_destino, peso_total_kg, volume_total_m3, valor_frete, prazo_entrega_dias,
     data_hora_entrega, status_frete, dias_atraso, houve_avaria)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 0, FALSE);

--QUERY: frete_do_pedido
SELECT fr.id_frete, fr.status_frete, fr.valor_frete, fr.prazo_entrega_dias, tr.nome_transportadora,
       ld.cidade, ld.estado, te.data AS data_envio, teg.data AS data_entrega
FROM estoque.fato_pedido_frete fr
JOIN estoque.dim_transportadora tr ON tr.id_transportadora = fr.fk_transportadora
LEFT JOIN geral.dim_localizacao ld ON ld.id_localizacao = fr.fk_localizacao_destino
LEFT JOIN geral.dim_tempo te ON te.id_tempo = fr.fk_tempo_envio
LEFT JOIN geral.dim_tempo teg ON teg.id_tempo = fr.fk_tempo_entrega
WHERE fr.numero_pedido = %s
ORDER BY fr.id_frete DESC LIMIT 1;

--QUERY: frete_enviar
-- Pedido Enviado: o frete sai (Em Trânsito) com a data de envio de hoje.
UPDATE estoque.fato_pedido_frete
SET status_frete = 'Em Trânsito', fk_tempo_envio = COALESCE(fk_tempo_envio, %(tempo)s)
WHERE numero_pedido = %(numero)s AND status_frete IN ('Aguardando', 'Coletado');

--QUERY: frete_entregar
-- Pedido Entregue: frete Entregue, com o atraso em relação a envio + prazo.
UPDATE estoque.fato_pedido_frete fr
SET status_frete = 'Entregue',
    fk_tempo_envio = COALESCE(fr.fk_tempo_envio, %(tempo)s),
    fk_tempo_entrega = %(tempo)s,
    data_hora_entrega = %(quando)s,
    dias_atraso = GREATEST(%(quando)s::date - (
        COALESCE((SELECT data FROM geral.dim_tempo WHERE id_tempo = fr.fk_tempo_envio), %(quando)s::date)
        + COALESCE(fr.prazo_entrega_dias, 0)), 0)
WHERE fr.numero_pedido = %(numero)s AND fr.status_frete IN ('Aguardando', 'Coletado', 'Em Trânsito');

--QUERY: frete_cancelar_nao_enviado
-- Cancelado antes de sair: não houve frete.
DELETE FROM estoque.fato_pedido_frete
WHERE numero_pedido = %s AND status_frete IN ('Aguardando', 'Coletado');

--QUERY: frete_devolver
-- Cancelado já em trânsito: a mercadoria volta.
UPDATE estoque.fato_pedido_frete SET status_frete = 'Devolvido'
WHERE numero_pedido = %s AND status_frete = 'Em Trânsito';
