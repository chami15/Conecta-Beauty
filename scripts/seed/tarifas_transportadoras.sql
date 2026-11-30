-- =====================================================================================
-- Tarifas de frete diferentes por transportadora (opcional, para a cotação na venda).
-- O ERP gerado deixou todas com R$ 5,00/kg e R$ 2,00 por volume, então a cotação dava o
-- mesmo preço para todas. Aqui a tarifa acompanha o prazo: quem entrega mais rápido cobra mais.
--   prazo  4 dias -> ~ R$ 7,00/kg e R$ 3,70/volume
--   prazo 15 dias -> ~ R$ 5,50/kg e R$ 2,75/volume
--   prazo 26 dias -> ~ R$ 4,10/kg e R$ 1,85/volume
-- Pode rodar de novo (só recalcula). Depois dá para ajustar uma a uma em Administrativo > Transportadoras.
-- =====================================================================================
UPDATE estoque.dim_transportadora
SET frete_kg_base    = ROUND(3.50 + 4.00 * (1 - LEAST(GREATEST(COALESCE(media_entrega, 7), 0), 30) / 30.0), 2),
    adicional_volume = ROUND(1.50 + 2.50 * (1 - LEAST(GREATEST(COALESCE(media_entrega, 7), 0), 30) / 30.0), 2);

SELECT nome_transportadora, media_entrega AS prazo_dias, frete_kg_base, adicional_volume
FROM estoque.dim_transportadora ORDER BY media_entrega;
