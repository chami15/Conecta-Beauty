-- Cliente ativo/inativo (rodar uma vez no banco; pode rodar de novo sem efeito).
-- Cliente com vendas não pode ser excluído (o histórico depende dele). Em vez disso ele é
-- marcado como inativo: some da busca da tela de Vendas, mas continua nos relatórios.
ALTER TABLE administrativo.dim_clientes
    ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;
