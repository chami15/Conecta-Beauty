"""
Vendas: registrar e acompanhar pedidos (tela operacional).

Uma venda é gravada numa única transação, no mesmo padrão dos dados do ERP:
  - financeiro.fato_pedido (o pedido) e financeiro.fato_venda (um registro por item);
  - estoque.fato_movimentacao_estoque: saída "Venda" por item. O trigger trg_atualizar_saldo
    calcula o saldo e recusa a saída sem estoque, o que desfaz a venda inteira;
  - financeiro.fato_transacao_financeira: receita "Venda pedido #N" (itens + frete) e custo
    "CMV pedido #N" (custo x quantidade).
Cancelar um pedido devolve os itens ao estoque ("Devolução Cliente") e cancela as transações.
"""
from datetime import datetime

from fastapi import HTTPException
from psycopg2 import errors

from utils.db import Database
from utils.query_executor import executar_query
from utils.sql_manager import sql_manager

MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto",
         "Setembro", "Outubro", "Novembro", "Dezembro"]
DIAS_SEMANA = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"]

# Próximos status possíveis a partir de cada status (Cancelado e Entregue são finais).
TRANSICOES = {
    "Pendente": {"Confirmado", "Cancelado"},
    "Confirmado": {"Enviado", "Cancelado"},
    "Enviado": {"Entregue", "Cancelado"},
    "Entregue": set(),
    "Cancelado": set(),
}


def _q(nome):
    return sql_manager.load_query(f"pedidos:{nome}")


def _f(valor):
    return float(valor) if valor is not None else None


# ---------------------------------------------------------------- consultas
def opcoes_clientes(busca: str, limite: int) -> list:
    termo = f"%{busca}%"
    rows = executar_query("pedidos:opcoes_clientes", params=(busca, termo, termo, limite))
    return [
        {"id_cliente": r["id_cliente"], "nome": r["nome"], "documento": r["documento"],
         "cidade": r["cidade"], "estado": r["estado"]}
        for r in rows
    ]


def opcoes_produtos(busca: str, limite: int) -> list:
    rows = executar_query("pedidos:opcoes_produtos", params=(busca, f"%{busca}%", limite))
    return [
        {"id_produto": r["id_produto"], "nome_produto": r["nome_produto"],
         "custo_unitario": _f(r["custo_unitario"]), "preco_sugerido": _f(r["preco_sugerido"]),
         "saldo_atual": int(r["saldo_atual"]), "estoque_min": r["estoque_min"]}
        for r in rows
    ]


def _fmt_pedido(r) -> dict:
    return {
        "numero_pedido": r["numero_pedido"],
        "data_hora_pedido": r["data_hora_pedido"].isoformat() if r["data_hora_pedido"] else None,
        "cliente": r["cliente"],
        "canal_venda": r["canal_venda"],
        "forma_pagamento": r["forma_pagamento"],
        "qtd_itens": r["qtd_itens"],
        "valor_total": _f(r["valor_total"]),
        "valor_frete": _f(r["valor_frete"]),
        "status_pedido": r["status_pedido"],
        "proximos_status": sorted(TRANSICOES.get(r["status_pedido"], set())),
    }


def listar_pedidos(page: int, page_size: int, status: str | None) -> dict:
    rows = executar_query("pedidos:listar_pedidos", params=(status, status, page_size, (page - 1) * page_size))
    total = executar_query("pedidos:total_pedidos", params=(status, status))
    resumo = {r["status_pedido"]: int(r["quantidade"]) for r in executar_query("pedidos:resumo_status")}
    return {"data": [_fmt_pedido(r) for r in rows], "total": int(total[0]["total"]),
            "page": page, "page_size": page_size, "resumo_status": resumo}


def buscar_pedido(numero: int) -> dict:
    rows = executar_query("pedidos:buscar_pedido", params=(numero,))
    if not rows:
        raise HTTPException(404, f"Pedido {numero} não encontrado")
    pedido = _fmt_pedido(rows[0])
    pedido["itens"] = [
        {"numero_item": i["numero_item"], "fk_produto": i["fk_produto"], "nome_produto": i["nome_produto"],
         "quantidade": i["quantidade"], "valor_unitario": _f(i["valor_unitario"]), "valor_total": _f(i["valor_total"])}
        for i in executar_query("pedidos:itens_pedido", params=(numero,))
    ]
    return pedido


# ---------------------------------------------------------------- gravação
def _id_tempo(db, quando: datetime) -> int:
    d = quando.date()
    db.execute(_q("inserir_tempo"), (d, d.day, d.month, MESES[d.month - 1], (d.month - 1) // 3 + 1,
                                      d.year, DIAS_SEMANA[d.weekday()]))
    db.execute(_q("id_tempo"), (d,))
    return db.fetchone()[0]


def _tipo_movimentacao(db, nome: str) -> int:
    db.execute(_q("tipo_movimentacao"), (nome,))
    linha = db.fetchone()
    if linha is None:
        raise HTTPException(500, f"Tipo de movimentação '{nome}' não cadastrado em estoque.dim_tipo_movimentacao")
    return linha[0]


def criar_pedido(body) -> dict:
    quando = body.data_hora_pedido or datetime.now().replace(microsecond=0)
    if body.status_pedido == "Cancelado":
        raise HTTPException(422, "Um pedido novo não pode nascer cancelado.")
    ids = [i.fk_produto for i in body.itens]
    if len(set(ids)) != len(ids):
        raise HTTPException(422, "O mesmo produto aparece em mais de um item: junte as quantidades num item só.")

    with Database() as db:
        try:
            db.execute(_q("produtos_venda"), (ids,))
            produtos = {r[0]: {"nome": r[1], "custo": float(r[2]), "saldo": int(r[3])} for r in db.fetchall()}
            faltando = [i for i in ids if i not in produtos]
            if faltando:
                raise HTTPException(422, f"Produto(s) não encontrado(s): {faltando}")
            # Confere o estoque antes de gravar, para dar uma mensagem clara (o trigger é a garantia).
            sem_saldo = [f"{produtos[i.fk_produto]['nome']} (saldo {produtos[i.fk_produto]['saldo']}, pedido {i.quantidade})"
                         for i in body.itens if i.quantidade > produtos[i.fk_produto]["saldo"]]
            if sem_saldo:
                raise HTTPException(422, "Estoque insuficiente: " + "; ".join(sem_saldo))

            db.execute(_q("travar_numeracao"))
            db.execute(_q("proximo_numero_pedido"))
            numero = db.fetchone()[0]
            fk_tempo = _id_tempo(db, quando)
            tipo_venda = _tipo_movimentacao(db, "Venda")

            valor_itens = round(sum(i.quantidade * i.valor_unitario for i in body.itens), 2)
            custo_total = round(sum(i.quantidade * produtos[i.fk_produto]["custo"] for i in body.itens), 2)
            unidades = sum(i.quantidade for i in body.itens)

            db.execute(_q("inserir_pedido"), (numero, fk_tempo, body.fk_cliente, body.fk_canal_venda,
                                              body.fk_forma_pagamento, unidades, valor_itens, body.valor_frete,
                                              body.status_pedido, quando))
            for n, item in enumerate(body.itens, start=1):
                total_item = round(item.quantidade * item.valor_unitario, 2)
                db.execute(_q("inserir_item"), (numero, n, fk_tempo, body.fk_cliente, item.fk_produto,
                                                body.fk_canal_venda, body.fk_forma_pagamento, item.quantidade,
                                                item.valor_unitario, total_item, quando))
                db.execute(_q("inserir_movimentacao"), (fk_tempo, item.fk_produto, tipo_venda, item.quantidade,
                                                        item.valor_unitario, total_item, quando))

            status_receita = "Paga" if body.status_pedido == "Entregue" else "Confirmada"
            db.execute(_q("inserir_transacao"), (fk_tempo, body.fk_forma_pagamento, "Credito",
                                                 round(valor_itens + body.valor_frete, 2), status_receita,
                                                 f"Venda pedido #{numero}", quando))
            db.execute(_q("inserir_transacao"), (fk_tempo, body.fk_forma_pagamento, "Debito", custo_total,
                                                 "Confirmada", f"CMV pedido #{numero}", quando))
            db.commit()
        except HTTPException:
            db.rollback()
            raise
        except errors.RaiseException as e:  # trigger de saldo: outra venda levou o estoque no meio do caminho
            db.rollback()
            raise HTTPException(422, f"Estoque insuficiente: {e.diag.message_primary}")
        except errors.ForeignKeyViolation as e:
            db.rollback()
            raise HTTPException(422, f"Cliente, canal ou forma de pagamento inexistente: {e.diag.message_detail}")

    return {"numero_pedido": numero, "valor_total": valor_itens, "valor_frete": body.valor_frete,
            "qtd_itens": unidades, "status_pedido": body.status_pedido}


def atualizar_status(numero: int, novo: str) -> dict:
    atual = buscar_pedido(numero)
    if novo not in TRANSICOES.get(atual["status_pedido"], set()):
        permitidos = ", ".join(sorted(TRANSICOES.get(atual["status_pedido"], set()))) or "nenhum (status final)"
        raise HTTPException(422, f"Pedido {numero} está '{atual['status_pedido']}': pode ir para {permitidos}.")

    agora = datetime.now().replace(microsecond=0)
    with Database() as db:
        try:
            db.execute(_q("atualizar_status_pedido"), (novo, numero))
            if novo == "Entregue":
                db.execute(_q("status_receita_pedido"), ("Paga", f"Venda pedido #{numero}"))
            if novo == "Cancelado":
                # Devolve os itens ao estoque e cancela a receita e o custo do pedido.
                fk_tempo = _id_tempo(db, agora)
                tipo_devolucao = _tipo_movimentacao(db, "Devolução Cliente")
                for item in atual["itens"]:
                    db.execute(_q("inserir_movimentacao"), (fk_tempo, item["fk_produto"], tipo_devolucao,
                                                            item["quantidade"], item["valor_unitario"],
                                                            item["valor_total"], agora))
                db.execute(_q("cancelar_transacoes_pedido"), (f"Venda pedido #{numero}", f"CMV pedido #{numero}"))
            db.commit()
        except HTTPException:
            db.rollback()
            raise
    return buscar_pedido(numero)
