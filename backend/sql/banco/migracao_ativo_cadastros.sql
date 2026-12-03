-- Status ativo/inativo nos cadastros (rodar uma vez no banco; pode rodar de novo sem efeito).
-- Registro com vendas, compras ou movimentações não pode ser excluído (o histórico depende dele).
-- Em vez disso ele é marcado como inativo: some das opções de venda e compra, mas continua
-- nos relatórios, no Data Warehouse e no Power BI.
ALTER TABLE administrativo.dim_clientes
    ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE administrativo.dim_fornecedor
    ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE financeiro.dim_forma_pagamento
    ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;
