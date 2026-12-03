-- ===================== KPIs =====================

--QUERY: kpi_produto_lider
SELECT p.nome_produto, 
       SUM(v.valor_total) AS faturamento
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN administrativo.dim_produtos p ON v.fk_produto = p.id_produto
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY p.nome_produto
ORDER BY faturamento DESC
LIMIT 1;

--QUERY: kpi_melhor_cliente
SELECT c.nome, 
       SUM(v.valor_total) AS faturamento
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN administrativo.dim_clientes c ON v.fk_cliente = c.id_cliente
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY c.nome
ORDER BY faturamento DESC
LIMIT 1;

--QUERY: kpi_top_fornecedor
SELECT f.nome_fornecedor, 
       SUM(v.valor_total) AS faturamento
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN administrativo.dim_produtos p ON v.fk_produto = p.id_produto
JOIN administrativo.dim_fornecedor f ON p.id_fornecedor = f.id_fornecedor
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY f.nome_fornecedor
ORDER BY faturamento DESC
LIMIT 1;

--QUERY: kpi_canal_numero1
SELECT cv.canal_venda, 
       COUNT(DISTINCT v.numero_pedido) AS qtd_pedidos, 
       SUM(v.valor_total) AS faturamento
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN administrativo.dim_canal_venda cv ON v.fk_canal_venda = cv.id_canal_venda
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY cv.canal_venda
ORDER BY faturamento DESC
LIMIT 1;

-- ===================== GRÁFICOS =====================

--QUERY: canais_por_venda
SELECT cv.canal_venda,
       cv.tipo_canal,
       COUNT(DISTINCT v.numero_pedido) AS qtd_pedidos,
       SUM(v.valor_total) AS faturamento
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN administrativo.dim_canal_venda cv ON v.fk_canal_venda = cv.id_canal_venda
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY cv.canal_venda, cv.tipo_canal
ORDER BY faturamento DESC;

--QUERY: clientes_por_regiao
-- Cliente sem localizacao (Instagram e Facebook nao informam o estado) entra como
-- 'Nao informada', em vez de sumir do grafico.
SELECT COALESCE(loc.regiao, 'Não informada') AS regiao,
       COALESCE(loc.estado, 'NI') AS estado,
       COUNT(DISTINCT v.fk_cliente) AS qtd_clientes,
       SUM(v.valor_total) AS faturamento
FROM financeiro.fato_venda v
JOIN financeiro.fato_pedido pd_ok ON pd_ok.numero_pedido = v.numero_pedido AND pd_ok.status_pedido <> 'Cancelado'  -- pedido cancelado não é faturamento
JOIN administrativo.dim_clientes c ON v.fk_cliente = c.id_cliente
LEFT JOIN geral.dim_localizacao loc ON c.fk_localizacao = loc.id_localizacao
JOIN geral.dim_tempo t ON v.fk_tempo = t.id_tempo
WHERE (%s IS NULL OR t.ano = %s)
  AND (%s IS NULL OR t.mes = %s)
GROUP BY 1, 2
ORDER BY 1, faturamento DESC;

-- ===================== CRUD CLIENTES =====================

--QUERY: listar_clientes
-- Filtros no banco (não só na página da tela): busca por nome/documento/telefone/cidade e estado
-- ('NI' = clientes sem localização).
SELECT c.id_cliente,
       c.nome,
       c.sexo,
       c.documento,
       c.telefone,
       c.endereco_completo,
       l.cidade,
       l.estado,
       l.regiao,
       c.ativo,
       c.created_at,
       c.update_at
FROM administrativo.dim_clientes c
LEFT JOIN geral.dim_localizacao l ON c.fk_localizacao = l.id_localizacao
WHERE (%(busca)s = '' OR c.nome ILIKE %(like)s OR COALESCE(c.documento, '') ILIKE %(like)s
       OR COALESCE(c.telefone, '') ILIKE %(like)s OR COALESCE(l.cidade, '') ILIKE %(like)s)
  AND (%(estado)s = '' OR l.estado = %(estado)s OR (%(estado)s = 'NI' AND l.estado IS NULL))
  AND (%(ativo)s = '' OR (%(ativo)s = 'ativos' AND c.ativo) OR (%(ativo)s = 'inativos' AND NOT c.ativo))
ORDER BY c.id_cliente DESC
LIMIT %(limite)s OFFSET %(offset)s;

--QUERY: total_clientes
SELECT COUNT(*) AS total
FROM administrativo.dim_clientes c
LEFT JOIN geral.dim_localizacao l ON c.fk_localizacao = l.id_localizacao
WHERE (%(busca)s = '' OR c.nome ILIKE %(like)s OR COALESCE(c.documento, '') ILIKE %(like)s
       OR COALESCE(c.telefone, '') ILIKE %(like)s OR COALESCE(l.cidade, '') ILIKE %(like)s)
  AND (%(estado)s = '' OR l.estado = %(estado)s OR (%(estado)s = 'NI' AND l.estado IS NULL))
  AND (%(ativo)s = '' OR (%(ativo)s = 'ativos' AND c.ativo) OR (%(ativo)s = 'inativos' AND NOT c.ativo));

--QUERY: buscar_cliente
SELECT c.id_cliente, 
       c.nome, 
       c.sexo, 
       c.documento, 
       c.telefone,
       c.endereco_completo, 
       l.cidade, 
       l.estado, 
       l.regiao,
       c.ativo,
       c.created_at, 
       c.update_at
FROM administrativo.dim_clientes c
LEFT JOIN geral.dim_localizacao l ON c.fk_localizacao = l.id_localizacao
WHERE c.id_cliente = %s;

--QUERY: inserir_cliente
INSERT INTO administrativo.dim_clientes
    (nome, sexo, documento, fk_localizacao, telefone, endereco_completo, ativo)
VALUES (%s, %s, %s, %s, %s, %s, %s)
RETURNING id_cliente;

--QUERY: atualizar_cliente
UPDATE administrativo.dim_clientes
SET nome = %s,
    sexo = %s,
    documento = %s,
    fk_localizacao = %s,
    telefone = %s,
    endereco_completo = %s,
    ativo = %s,
    update_at = NOW()
WHERE id_cliente = %s
RETURNING id_cliente;

--QUERY: deletar_cliente
DELETE FROM administrativo.dim_clientes WHERE id_cliente = %s RETURNING id_cliente;

-- ===================== CRUD PRODUTOS =====================

--QUERY: listar_produtos
SELECT p.id_produto,
       p.nome_produto,
       p.descricao,
       p.custo_unitario,
       p.peso_kg,
       p.estoque_min,
       p.estoque_max,
       p.ativo,
       COALESCE(sal.saldo_atual, 0) AS saldo_atual,
       cat.categoria,
       cat.subcategoria,
       f.nome_fornecedor,
       p.created_at,
       p.update_at
FROM administrativo.dim_produtos p
LEFT JOIN administrativo.dim_categoria_produto cat ON p.id_categoria = cat.id_categoria
LEFT JOIN administrativo.dim_fornecedor f ON p.id_fornecedor = f.id_fornecedor
-- Saldo atual: o da última movimentação de estoque do produto (mesma regra da tela de Vendas).
LEFT JOIN LATERAL (
    SELECT m.saldo_atual FROM estoque.fato_movimentacao_estoque m
    WHERE m.fk_produto = p.id_produto ORDER BY m.id_movimentacao DESC LIMIT 1
) sal ON TRUE
WHERE (%(busca)s = '' OR p.nome_produto ILIKE %(like)s OR COALESCE(cat.categoria, '') ILIKE %(like)s
       OR COALESCE(f.nome_fornecedor, '') ILIKE %(like)s)
  AND (%(ativo)s = '' OR (%(ativo)s = 'ativos' AND p.ativo) OR (%(ativo)s = 'inativos' AND NOT p.ativo))
ORDER BY p.id_produto DESC
LIMIT %(limite)s OFFSET %(offset)s;

--QUERY: total_produtos
SELECT COUNT(*) AS total
FROM administrativo.dim_produtos p
LEFT JOIN administrativo.dim_categoria_produto cat ON p.id_categoria = cat.id_categoria
LEFT JOIN administrativo.dim_fornecedor f ON p.id_fornecedor = f.id_fornecedor
WHERE (%(busca)s = '' OR p.nome_produto ILIKE %(like)s OR COALESCE(cat.categoria, '') ILIKE %(like)s
       OR COALESCE(f.nome_fornecedor, '') ILIKE %(like)s)
  AND (%(ativo)s = '' OR (%(ativo)s = 'ativos' AND p.ativo) OR (%(ativo)s = 'inativos' AND NOT p.ativo));

--QUERY: buscar_produto
SELECT p.id_produto, 
       p.nome_produto, 
       p.descricao,
       p.custo_unitario,
       p.peso_kg, 
       p.altura_cm, 
       p.largura_cm, 
       p.profundidade_cm,
       p.estoque_min, 
       p.estoque_max, 
       p.ativo,
       p.id_categoria, 
       cat.categoria, 
       cat.subcategoria,
       p.id_fornecedor, 
       f.nome_fornecedor,
       p.created_at, 
       p.update_at
FROM administrativo.dim_produtos p
LEFT JOIN administrativo.dim_categoria_produto cat ON p.id_categoria = cat.id_categoria
LEFT JOIN administrativo.dim_fornecedor f ON p.id_fornecedor = f.id_fornecedor
WHERE p.id_produto = %s;

--QUERY: inserir_produto
INSERT INTO administrativo.dim_produtos
    (nome_produto, descricao, id_categoria, id_fornecedor, custo_unitario,
     peso_kg, altura_cm, largura_cm, profundidade_cm, estoque_min, estoque_max, ativo)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
RETURNING id_produto;

--QUERY: atualizar_produto
UPDATE administrativo.dim_produtos
SET nome_produto = %s,
    descricao = %s,
    id_categoria = %s,
    id_fornecedor = %s,
    custo_unitario = %s,
    peso_kg = %s,
    altura_cm = %s,
    largura_cm = %s,
    profundidade_cm = %s,
    estoque_min = %s,
    estoque_max = %s,
    ativo = %s,
    update_at = NOW()
WHERE id_produto = %s
RETURNING id_produto;

--QUERY: deletar_produto
DELETE FROM administrativo.dim_produtos WHERE id_produto = %s RETURNING id_produto;

-- ===================== CRUD FORNECEDORES =====================

--QUERY: listar_fornecedores
SELECT f.id_fornecedor,
       f.nome_fornecedor,
       f.cnpj, f.telefone,
       f.endereco_completo,
       l.cidade,
       l.estado,
       l.regiao,
       f.ativo,
       f.created_at,
       f.update_at
FROM administrativo.dim_fornecedor f
LEFT JOIN geral.dim_localizacao l ON f.id_localizacao = l.id_localizacao
WHERE (%(busca)s = '' OR f.nome_fornecedor ILIKE %(like)s OR COALESCE(f.cnpj, '') ILIKE %(like)s
       OR COALESCE(l.cidade, '') ILIKE %(like)s)
  AND (%(estado)s = '' OR l.estado = %(estado)s OR (%(estado)s = 'NI' AND l.estado IS NULL))
  AND (%(ativo)s = '' OR (%(ativo)s = 'ativos' AND f.ativo) OR (%(ativo)s = 'inativos' AND NOT f.ativo))
ORDER BY f.id_fornecedor DESC
LIMIT %(limite)s OFFSET %(offset)s;

--QUERY: total_fornecedores
SELECT COUNT(*) AS total
FROM administrativo.dim_fornecedor f
LEFT JOIN geral.dim_localizacao l ON f.id_localizacao = l.id_localizacao
WHERE (%(busca)s = '' OR f.nome_fornecedor ILIKE %(like)s OR COALESCE(f.cnpj, '') ILIKE %(like)s
       OR COALESCE(l.cidade, '') ILIKE %(like)s)
  AND (%(estado)s = '' OR l.estado = %(estado)s OR (%(estado)s = 'NI' AND l.estado IS NULL))
  AND (%(ativo)s = '' OR (%(ativo)s = 'ativos' AND f.ativo) OR (%(ativo)s = 'inativos' AND NOT f.ativo));

--QUERY: buscar_fornecedor
SELECT f.id_fornecedor, 
       f.nome_fornecedor, 
       f.cnpj, 
       f.telefone,
       f.endereco_completo, 
       l.cidade, 
       l.estado, 
       l.regiao,
       f.ativo,
       f.created_at, 
       f.update_at
FROM administrativo.dim_fornecedor f
LEFT JOIN geral.dim_localizacao l ON f.id_localizacao = l.id_localizacao
WHERE f.id_fornecedor = %s;

--QUERY: inserir_fornecedor
INSERT INTO administrativo.dim_fornecedor
    (nome_fornecedor, cnpj, telefone, id_localizacao, endereco_completo, ativo)
VALUES (%s, %s, %s, %s, %s, %s)
RETURNING id_fornecedor;

--QUERY: atualizar_fornecedor
UPDATE administrativo.dim_fornecedor
SET nome_fornecedor = %s,
    cnpj = %s,
    telefone = %s,
    id_localizacao = %s,
    endereco_completo = %s,
    ativo = %s,
    update_at = NOW()
WHERE id_fornecedor = %s
RETURNING id_fornecedor;

--QUERY: deletar_fornecedor
DELETE FROM administrativo.dim_fornecedor WHERE id_fornecedor = %s RETURNING id_fornecedor;

-- ===================== CRUD CANAIS DE VENDA =====================

--QUERY: listar_canais
SELECT id_canal_venda, 
       canal_venda, 
       tipo_canal, 
       ativo
FROM administrativo.dim_canal_venda
ORDER BY id_canal_venda DESC;

--QUERY: buscar_canal
SELECT id_canal_venda, 
       canal_venda, 
       tipo_canal, 
       ativo
FROM administrativo.dim_canal_venda
WHERE id_canal_venda = %s;

--QUERY: inserir_canal
INSERT INTO administrativo.dim_canal_venda (canal_venda, tipo_canal, ativo)
VALUES (%s, %s, %s)
RETURNING id_canal_venda;

--QUERY: atualizar_canal
UPDATE administrativo.dim_canal_venda
SET canal_venda = %s,
    tipo_canal = %s,
    ativo = %s
WHERE id_canal_venda = %s
RETURNING id_canal_venda;

--QUERY: deletar_canal
DELETE FROM administrativo.dim_canal_venda WHERE id_canal_venda = %s RETURNING id_canal_venda;

--QUERY: listar_estados
SELECT DISTINCT estado FROM geral.dim_localizacao WHERE estado IS NOT NULL ORDER BY estado;
