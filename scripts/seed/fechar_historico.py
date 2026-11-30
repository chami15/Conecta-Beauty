"""
Fecha o histórico anterior a 2026: o ERP gerado deixou pedidos antigos "em aberto"
(Pendente, Confirmado, Enviado) e centenas de receitas de 2021 a 2025 sem receber.

O que faz (só pedidos com data antes de --corte, padrão 2026-01-01):
  1. Receitas "Venda pedido #N" ainda Prevista/Confirmada passam a Paga, com data de
     pagamento de 1 a 20 dias depois do pedido. Cerca de 3% ficam em aberto de propósito
     (inadimplência: o financeiro continua cobrando).
  2. Pedido com a receita paga -> Entregue. Pedido com a receita ainda em aberto -> Enviado
     (entregue ao cliente, mas sem pagamento).
  3. Frete desses pedidos que ficou Aguardando/Coletado/Em Trânsito -> Entregue.
  4. Atualiza os cubos OLAP.

Pedidos de 2026 e cancelados não mudam. O estado anterior de cada linha alterada fica em
financeiro.controle_fechar_historico, e --desfazer volta tudo.

Uso (na raiz do projeto, com o backend/.env preenchido):
  python scripts/seed/fechar_historico.py              # só mostra o que faria
  python scripts/seed/fechar_historico.py --executar   # grava
  python scripts/seed/fechar_historico.py --desfazer   # volta ao estado anterior
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "datalake"))

from carregar_dw import atualizar_cubos, conectar  # noqa: E402

DDL = """
CREATE TABLE IF NOT EXISTS financeiro.controle_fechar_historico(
    tabela          VARCHAR(40) NOT NULL,
    id              INT NOT NULL,
    status_anterior VARCHAR(30),
    fk_data_anterior INT,
    data_hora_anterior TIMESTAMP,
    alterado_em     TIMESTAMP NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tabela, id)
)
"""

# Pedidos antigos e a receita de cada um. Fica em aberto de propósito quem tem numero % 30 = 0.
ALVOS = """
CREATE TEMP TABLE alvo ON COMMIT DROP AS
SELECT p.numero_pedido,
       p.status_pedido,
       p.data_hora_pedido::date AS data_pedido,
       r.id_transacao,
       r.status_transacao,
       (p.numero_pedido %% 30 = 0) AS fica_aberta
FROM financeiro.fato_pedido p
LEFT JOIN financeiro.fato_transacao_financeira r
       ON r.historico = 'Venda pedido #' || p.numero_pedido AND r.tipo_transacao = 'Credito'
WHERE p.data_hora_pedido < %(corte)s
  AND p.status_pedido <> 'Cancelado'
"""

GUARDAR_RECEITAS = """
INSERT INTO financeiro.controle_fechar_historico (tabela, id, status_anterior, fk_data_anterior)
SELECT 'transacao', tf.id_transacao, tf.status_transacao, tf.fk_data_pagamento
FROM financeiro.fato_transacao_financeira tf
JOIN alvo a ON a.id_transacao = tf.id_transacao
WHERE a.status_transacao IN ('Prevista', 'Confirmada') AND NOT a.fica_aberta
ON CONFLICT (tabela, id) DO NOTHING
"""
PAGAR_RECEITAS = """
UPDATE financeiro.fato_transacao_financeira tf
SET status_transacao = 'Paga',
    fk_data_pagamento = COALESCE(
        (SELECT id_tempo FROM geral.dim_tempo
          WHERE data = a.data_pedido + (1 + a.numero_pedido %% 20)),
        tf.fk_data_pagamento)
FROM alvo a
WHERE a.id_transacao = tf.id_transacao
  AND a.status_transacao IN ('Prevista', 'Confirmada') AND NOT a.fica_aberta
"""

GUARDAR_PEDIDOS = """
INSERT INTO financeiro.controle_fechar_historico (tabela, id, status_anterior)
SELECT 'pedido', a.numero_pedido, a.status_pedido
FROM alvo a
WHERE a.status_pedido IN ('Pendente', 'Confirmado', 'Enviado')
ON CONFLICT (tabela, id) DO NOTHING
"""
FECHAR_PEDIDOS = """
UPDATE financeiro.fato_pedido p
SET status_pedido = CASE
        WHEN a.status_transacao IN ('Prevista', 'Confirmada') AND a.fica_aberta THEN 'Enviado'
        ELSE 'Entregue' END
FROM alvo a
WHERE a.numero_pedido = p.numero_pedido
  AND a.status_pedido IN ('Pendente', 'Confirmado', 'Enviado')
"""

GUARDAR_FRETES = """
INSERT INTO financeiro.controle_fechar_historico (tabela, id, status_anterior, fk_data_anterior, data_hora_anterior)
SELECT 'frete', f.id_frete, f.status_frete, f.fk_tempo_entrega, f.data_hora_entrega
FROM estoque.fato_pedido_frete f
JOIN alvo a ON a.numero_pedido = f.numero_pedido
WHERE f.status_frete IN ('Aguardando', 'Coletado', 'Em Trânsito')
ON CONFLICT (tabela, id) DO NOTHING
"""
ENTREGAR_FRETES = """
UPDATE estoque.fato_pedido_frete f
SET status_frete = 'Entregue',
    data_hora_entrega = COALESCE(f.data_hora_entrega,
        (te.data + COALESCE(f.prazo_entrega_dias, 7))::timestamp + TIME '14:00'),
    fk_tempo_entrega = COALESCE(f.fk_tempo_entrega,
        (SELECT id_tempo FROM geral.dim_tempo WHERE data = te.data + COALESCE(f.prazo_entrega_dias, 7)))
FROM alvo a, geral.dim_tempo te
WHERE a.numero_pedido = f.numero_pedido
  AND te.id_tempo = COALESCE(f.fk_tempo_envio, (SELECT fk_tempo FROM financeiro.fato_pedido WHERE numero_pedido = f.numero_pedido))
  AND f.status_frete IN ('Aguardando', 'Coletado', 'Em Trânsito')
"""

DESFAZER = [
    """UPDATE financeiro.fato_transacao_financeira tf
       SET status_transacao = c.status_anterior, fk_data_pagamento = c.fk_data_anterior
       FROM financeiro.controle_fechar_historico c
       WHERE c.tabela = 'transacao' AND c.id = tf.id_transacao""",
    """UPDATE financeiro.fato_pedido p SET status_pedido = c.status_anterior
       FROM financeiro.controle_fechar_historico c
       WHERE c.tabela = 'pedido' AND c.id = p.numero_pedido""",
    """UPDATE estoque.fato_pedido_frete f
       SET status_frete = c.status_anterior, fk_tempo_entrega = c.fk_data_anterior,
           data_hora_entrega = c.data_hora_anterior
       FROM financeiro.controle_fechar_historico c
       WHERE c.tabela = 'frete' AND c.id = f.id_frete""",
    "DELETE FROM financeiro.controle_fechar_historico",
]

RESUMO = """
SELECT
  COUNT(*) FILTER (WHERE status_transacao IN ('Prevista','Confirmada') AND NOT fica_aberta) AS receitas_a_pagar,
  COUNT(*) FILTER (WHERE status_transacao IN ('Prevista','Confirmada') AND fica_aberta)     AS receitas_em_aberto,
  COUNT(*) FILTER (WHERE status_pedido IN ('Pendente','Confirmado','Enviado')
                     AND NOT (status_transacao IN ('Prevista','Confirmada') AND fica_aberta)) AS pedidos_entregue,
  COUNT(*) FILTER (WHERE status_pedido IN ('Pendente','Confirmado')
                     AND status_transacao IN ('Prevista','Confirmada') AND fica_aberta)      AS pedidos_enviado
FROM alvo
"""
FRETES_ALVO = """
SELECT COUNT(*) FROM estoque.fato_pedido_frete f JOIN alvo a ON a.numero_pedido = f.numero_pedido
WHERE f.status_frete IN ('Aguardando', 'Coletado', 'Em Trânsito')
"""


def main():
    ap = argparse.ArgumentParser(description="Fecha pedidos e receitas antigos (antes de 2026)")
    ap.add_argument("--corte", default="2026-01-01", help="pedidos antes desta data (AAAA-MM-DD)")
    ap.add_argument("--executar", action="store_true", help="grava de verdade (sem isso, só mostra)")
    ap.add_argument("--desfazer", action="store_true", help="volta ao estado anterior")
    args = ap.parse_args()

    conexao = conectar()
    cur = conexao.cursor()

    if args.desfazer:
        cur.execute("SELECT to_regclass('financeiro.controle_fechar_historico')")
        if cur.fetchone()[0] is None:
            print("Nada para desfazer.")
            return
        cur.execute("SELECT tabela, COUNT(*) FROM financeiro.controle_fechar_historico GROUP BY tabela ORDER BY tabela")
        print("Voltando ao estado anterior:", dict(cur.fetchall()))
        for sql in DESFAZER:
            cur.execute(sql)
        conexao.commit()
        atualizar_cubos(conexao)
        print("Pronto. Cubos atualizados.")
        return

    params = {"corte": args.corte}
    cur.execute(DDL)
    cur.execute(ALVOS, params)
    cur.execute(RESUMO)
    r = dict(zip([d[0] for d in cur.description], cur.fetchone()))
    cur.execute(FRETES_ALVO)
    fretes = cur.fetchone()[0]
    print(f"Pedidos antes de {args.corte}:")
    print(f"  receitas que passam a Paga ........ {r['receitas_a_pagar']}")
    print(f"  receitas que ficam em aberto ...... {r['receitas_em_aberto']}  (inadimplência, de propósito)")
    print(f"  pedidos que passam a Entregue ..... {r['pedidos_entregue']}")
    print(f"  pedidos que passam a Enviado ...... {r['pedidos_enviado']}  (entregues, sem pagamento)")
    print(f"  fretes que passam a Entregue ...... {fretes}")

    if not args.executar:
        conexao.rollback()
        print("\nSimulação: nada foi gravado. Para gravar, rode de novo com --executar.")
        return

    for sql in (GUARDAR_RECEITAS, GUARDAR_FRETES, GUARDAR_PEDIDOS, ENTREGAR_FRETES, PAGAR_RECEITAS, FECHAR_PEDIDOS):
        cur.execute(sql, params)
    conexao.commit()
    atualizar_cubos(conexao)
    print("\nGravado e cubos atualizados. Para voltar atrás: --desfazer")


if __name__ == "__main__":
    main()
