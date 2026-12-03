from psycopg2 import errors
from fastapi import HTTPException
from utils.query_executor import executar_query
from utils.tempo import garantir_datas


def _time_params(ano=None, mes=None):
    return (ano, ano, mes, mes)


# ─────────────────────────────────────────────
# Analytics
# ─────────────────────────────────────────────

def get_kpis(ano=None, mes=None) -> dict:
    rows = executar_query("financeiro:kpis", params=_time_params(ano, mes))
    if not rows:
        return {"receita": 0, "despesas": 0, "resultado_liquido": 0, "inadimplencia_pct": 0, "valor_inadimplente": 0}

    r = rows[0]
    receita = float(r["receita"])
    despesas = float(r["despesas"])
    valor_inadimplente = float(r["valor_inadimplente"])
    qtd_inadimplente = int(r["qtd_inadimplente"])
    total_creditos = int(r["total_creditos"]) if r["total_creditos"] else 0

    inadimplencia_pct = round((qtd_inadimplente / total_creditos * 100), 1) if total_creditos > 0 else 0.0

    return {
        "receita": receita,
        "despesas": despesas,
        "resultado_liquido": round(receita - despesas, 2),
        "inadimplencia_pct": inadimplencia_pct,
        "valor_inadimplente": valor_inadimplente,
    }


def get_receita_vs_despesa(ano=None, mes=None) -> list:
    rows = executar_query("financeiro:receita_vs_despesa_mensal", params=_time_params(ano, mes))
    return [
        {
            "ano": r["ano"],
            "mes": r["mes"],
            "nome_mes": r["nome_mes"],
            "receita": float(r["receita"]),
            "despesas": float(r["despesas"]),
            "resultado": round(float(r["receita"]) - float(r["despesas"]), 2),
        }
        for r in rows
    ]


def get_mix_pagamento(ano=None, mes=None) -> list:
    rows = executar_query("financeiro:mix_forma_pagamento", params=_time_params(ano, mes))
    total = sum(float(r["faturamento"]) for r in rows)
    return [
        {
            "forma_pagamento": r["forma_pagamento"],
            "qtd_transacoes": int(r["qtd_transacoes"]),
            "faturamento": float(r["faturamento"]),
            "percentual": round(float(r["faturamento"]) / total * 100, 1) if total > 0 else 0,
        }
        for r in rows
    ]


# ─────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────

def fmt_transacao(r: dict) -> dict:
    return {
        "id": r["id_transacao"],
        "numero_transacao": r["numero_transacao"],
        "tipo_transacao": r["tipo_transacao"],
        "valor_total_transacao": float(r["valor_total_transacao"]),
        "status_transacao": r["status_transacao"],
        "historico": r["historico"],
        "forma_pagamento": r["forma_pagamento"],
        "data_pagamento": str(r["data_pagamento"]) if r["data_pagamento"] else None,
        "data_hora_lancamento": str(r["data_hora_lancamento"])[:19],
    }


# ─────────────────────────────────────────────
# CRUD — Transações
# ─────────────────────────────────────────────

def listar_transacoes(page: int = 1, page_size: int = 20) -> dict:
    offset = (page - 1) * page_size
    rows = executar_query("financeiro:listar_transacoes", params=(page_size, offset))
    total = executar_query("financeiro:total_transacoes")
    return {
        "data": [fmt_transacao(r) for r in rows],
        "total": int(total[0]["total"]) if total else 0,
        "page": page,
        "page_size": page_size,
    }


def listar_a_receber(page: int = 1, page_size: int = 20) -> dict:
    offset = (page - 1) * page_size
    rows = executar_query("financeiro:listar_a_receber", params=(page_size, offset))
    total = executar_query("financeiro:total_a_receber")
    return {
        "data": [fmt_transacao(r) for r in rows],
        "total": int(total[0]["total"]) if total else 0,
        "page": page,
        "page_size": page_size,
    }


def listar_a_pagar(page: int = 1, page_size: int = 20) -> dict:
    offset = (page - 1) * page_size
    rows = executar_query("financeiro:listar_a_pagar", params=(page_size, offset))
    total = executar_query("financeiro:total_a_pagar")
    return {
        "data": [fmt_transacao(r) for r in rows],
        "total": int(total[0]["total"]) if total else 0,
        "page": page,
        "page_size": page_size,
    }


def buscar_transacao(id: int) -> dict:
    rows = executar_query("financeiro:buscar_transacao", params=(id,))
    if not rows:
        raise HTTPException(404, "Transação não encontrada")
    return fmt_transacao(rows[0])


def criar_transacao(data) -> dict:
    garantir_datas(data.data_pagamento)
    rows = executar_query(
        "financeiro:inserir_transacao",
        returning=True,
        params=(
            data.numero_transacao,
            str(data.data_pagamento) if data.data_pagamento else None,
            data.fk_forma_pagamento,
            data.tipo_transacao,
            data.valor_total_transacao,
            data.status_transacao,
            data.historico,
        ),
    )
    return {"id_transacao": rows[0]["id_transacao"]}


def atualizar_transacao(id: int, data) -> dict:
    garantir_datas(data.data_pagamento)
    rows = executar_query(
        "financeiro:atualizar_transacao",
        returning=True,
        params=(
            data.numero_transacao,
            str(data.data_pagamento) if data.data_pagamento else None,
            data.fk_forma_pagamento,
            data.tipo_transacao,
            data.valor_total_transacao,
            data.status_transacao,
            data.historico,
            id,
        ),
    )
    if not rows:
        raise HTTPException(404, "Transação não encontrada")
    return {"id_transacao": rows[0]["id_transacao"]}


def deletar_transacao(id: int) -> dict:
    try:
        rows = executar_query("financeiro:deletar_transacao", returning=True, params=(id,))
        if not rows:
            raise HTTPException(404, "Transação não encontrada")
        return {"deleted": True, "id_transacao": id}
    except HTTPException:
        raise
    except errors.ForeignKeyViolation:
        raise HTTPException(409, "Não é possível excluir: transação possui registros vinculados")


# ─────────────────────────────────────────────
# CRUD — Formas de Pagamento
# ─────────────────────────────────────────────

def listar_formas_pagamento() -> list:
    rows = executar_query("financeiro:listar_formas_pagamento")
    return [{"id": r["id_forma_pagamento"], "forma_pagamento": r["forma_pagamento"], "ativo": r["ativo"]} for r in rows]


def buscar_forma_pagamento(id: int) -> dict:
    rows = executar_query("financeiro:buscar_forma_pagamento", params=(id,))
    if not rows:
        raise HTTPException(404, "Forma de pagamento não encontrada")
    return {"id": rows[0]["id_forma_pagamento"], "forma_pagamento": rows[0]["forma_pagamento"], "ativo": rows[0]["ativo"]}


def criar_forma_pagamento(data) -> dict:
    rows = executar_query(
        "financeiro:inserir_forma_pagamento",
        returning=True,
        params=(data.forma_pagamento.strip(), data.ativo),
    )
    return {"id_forma_pagamento": rows[0]["id_forma_pagamento"]}


def atualizar_forma_pagamento(id: int, data) -> dict:
    rows = executar_query(
        "financeiro:atualizar_forma_pagamento",
        returning=True,
        params=(data.forma_pagamento.strip(), data.ativo, id),
    )
    if not rows:
        raise HTTPException(404, "Forma de pagamento não encontrada")
    return {"id_forma_pagamento": rows[0]["id_forma_pagamento"]}


def deletar_forma_pagamento(id: int) -> dict:
    try:
        rows = executar_query("financeiro:deletar_forma_pagamento", returning=True, params=(id,))
        if not rows:
            raise HTTPException(404, "Forma de pagamento não encontrada")
        return {"deleted": True, "id_forma_pagamento": id}
    except HTTPException:
        raise
    except errors.ForeignKeyViolation:
        raise HTTPException(409, "Não é possível excluir: a forma de pagamento já foi usada em vendas ou contas. Para tirá-la de uso sem perder o histórico, edite e mude o status para Inativa.")


# ─────────────────────────────────────────────
# Contas a receber e a pagar (painel operacional)
# ─────────────────────────────────────────────

TIPO_CONTA = {"receber": "Credito", "pagar": "Debito"}


def resumo_contas() -> dict:
    vazio = {k: 0 for k in ("vencidas_qtd", "vencidas_valor", "hoje_qtd", "hoje_valor",
                            "semana_qtd", "semana_valor", "abertas_qtd", "abertas_valor", "mes_qtd", "mes_valor")}
    out = {"receber": dict(vazio), "pagar": dict(vazio)}
    for r in executar_query("financeiro:contas_resumo"):
        chave = "receber" if r["tipo_transacao"] == "Credito" else "pagar"
        out[chave] = {k: (float(r[k]) if k.endswith("_valor") else int(r[k])) for k in vazio}
    return out


# Categorias das contas lançadas pelo financeiro (vão para o DRE).
CATEGORIAS = {
    "pagar": ["Folha de pagamento", "Encargos e benefícios", "Impostos e taxas", "Aluguel e condomínio",
              "Água, luz e internet", "Marketing", "Manutenção", "Serviços de terceiros", "Provisões",
              "Outras despesas"],
    # lançada pela "Nova compra de mercadoria" (gera a entrada no estoque); fora do DRE como despesa
    "compra": ["Compra de mercadorias"],
    "receber": ["Outras receitas"],
}


def listar_contas(tipo: str, situacao: str, page: int, page_size: int,
                  de=None, ate=None, categoria: str = "") -> dict:
    filtros = {"tipo": TIPO_CONTA[tipo], "situacao": situacao, "de": de, "ate": ate, "categoria": categoria or ""}
    rows = executar_query("financeiro:listar_contas",
                          params={**filtros, "limite": page_size, "offset": (page - 1) * page_size})
    total = executar_query("financeiro:total_contas", params=filtros)[0]
    return {
        "data": [{**fmt_transacao(r), "fk_forma_pagamento": r["fk_forma_pagamento"], "categoria": r["categoria"],
                  "dias_atraso": int(r["dias_atraso"]) if r["dias_atraso"] is not None else None} for r in rows],
        "total": int(total["total"]),
        "valor_total": float(total["valor"]),
        "page": page,
        "page_size": page_size,
    }


def criar_conta(data) -> dict:
    tipo = getattr(data.tipo, "value", data.tipo)
    if data.categoria == "Compra de mercadorias":
        raise HTTPException(422, "Compra de mercadoria tem botão próprio (Nova compra): assim a entrada no estoque é feita junto.")
    validas = CATEGORIAS[tipo]
    categoria = data.categoria or validas[-1]
    if categoria not in validas:
        raise HTTPException(422, f"Categoria inválida para conta a {tipo}. Use uma destas: {', '.join(validas)}.")
    garantir_datas(data.vencimento)
    rows = executar_query("financeiro:inserir_conta", returning=True, params=(
        str(data.vencimento), data.fk_forma_pagamento, TIPO_CONTA[tipo], data.valor, data.descricao.strip(),
        categoria))
    return {"id_transacao": rows[0]["id_transacao"], "numero_transacao": rows[0]["numero_transacao"]}


def baixar_conta(id: int, data) -> dict:
    from datetime import date as _date
    quando = data.data_pagamento or _date.today()
    garantir_datas(quando)
    rows = executar_query("financeiro:baixar_conta", returning=True, params=(str(quando), data.fk_forma_pagamento, id))
    if not rows:
        _conta_nao_aberta(id)
    return buscar_transacao(id)


def cancelar_conta(id: int) -> dict:
    rows = executar_query("financeiro:cancelar_conta", returning=True, params=(id,))
    if not rows:
        _conta_nao_aberta(id)
    return buscar_transacao(id)


def _conta_nao_aberta(id: int):
    atual = buscar_transacao(id)  # 404 se não existir
    raise HTTPException(409, f"Esta conta já está '{atual['status_transacao']}': só contas em aberto "
                             "(Prevista ou Confirmada) podem ser baixadas ou canceladas. Atualize a lista.")



# ─────────────────────────────────────────────
# DRE (lucratividade)
# ─────────────────────────────────────────────

def get_dre(ano=None, mes=None) -> dict:
    p = {"ano": ano, "mes": mes}
    meses = {}

    def m(r):
        return meses.setdefault((r["ano"], r["mes"]), {"ano": r["ano"], "mes": r["mes"], "receita_produtos": 0.0,
                                                      "frete": 0.0, "outras_receitas": 0.0, "cmv": 0.0, "despesas": 0.0})

    for r in executar_query("financeiro:dre_vendas", params=p):
        m(r)["receita_produtos"] += float(r["receita_produtos"] or 0)
        m(r)["cmv"] += float(r["cmv"] or 0)
    for r in executar_query("financeiro:dre_frete", params=p):
        m(r)["frete"] += float(r["frete"] or 0)
    despesas_cat, receitas_cat = {}, {}
    for r in executar_query("financeiro:dre_lancamentos", params=p):
        v = float(r["valor"] or 0)
        if r["tipo_transacao"] == "Credito":
            m(r)["outras_receitas"] += v
            receitas_cat[r["categoria"]] = receitas_cat.get(r["categoria"], 0) + v
        else:
            m(r)["despesas"] += v
            despesas_cat[r["categoria"]] = despesas_cat.get(r["categoria"], 0) + v

    tot = {k: round(sum(x[k] for x in meses.values()), 2)
           for k in ("receita_produtos", "frete", "outras_receitas", "cmv", "despesas")}
    receita = tot["receita_produtos"] + tot["frete"] + tot["outras_receitas"]
    lucro_bruto = receita - tot["cmv"]
    resultado = lucro_bruto - tot["despesas"]
    pct = lambda x: round(x / receita * 100, 1) if receita else 0.0  # noqa: E731

    mensal = []
    for (a, mm), x in sorted(meses.items()):
        rec = x["receita_produtos"] + x["frete"] + x["outras_receitas"]
        mensal.append({"ano": a, "mes": mm, "receita": round(rec, 2), "cmv": round(x["cmv"], 2),
                       "lucro_bruto": round(rec - x["cmv"], 2), "despesas": round(x["despesas"], 2),
                       "resultado": round(rec - x["cmv"] - x["despesas"], 2)})
    return {
        "receita_produtos": tot["receita_produtos"], "frete": tot["frete"], "outras_receitas": tot["outras_receitas"],
        "receita_total": round(receita, 2), "cmv": tot["cmv"], "lucro_bruto": round(lucro_bruto, 2),
        "margem_bruta": pct(lucro_bruto), "despesas": tot["despesas"], "resultado": round(resultado, 2),
        "margem_liquida": pct(resultado),
        "despesas_por_categoria": sorted(({"categoria": k, "valor": round(v, 2)} for k, v in despesas_cat.items()),
                                         key=lambda d: -d["valor"]),
        "receitas_por_categoria": [{"categoria": k, "valor": round(v, 2)} for k, v in receitas_cat.items()],
        "mensal": mensal,
    }



# ─────────────────────────────────────────────
# Compra de mercadoria: conta a pagar + entrada no estoque, numa transação só
# ─────────────────────────────────────────────

def registrar_compra(body) -> dict:
    from datetime import date as _date, datetime as _dt
    from psycopg2 import errors as _errors
    from utils.db import Database
    from utils.sql_manager import sql_manager
    from app.api.analytics.vendas import _id_tempo, _tipo_movimentacao

    q = lambda nome: sql_manager.load_query(f"financeiro:{nome}")  # noqa: E731
    chegada = body.data_recebimento or _date.today()
    if chegada > _date.today():
        raise HTTPException(422, "A data de chegada da mercadoria não pode ser no futuro.")
    ids = [i.fk_produto for i in body.itens]
    if len(set(ids)) != len(ids):
        raise HTTPException(422, "O mesmo produto aparece em mais de um item: junte as quantidades num item só.")
    total = round(sum(i.quantidade * i.valor_unitario for i in body.itens), 2)
    if total <= 0:
        raise HTTPException(422, "O valor total da compra precisa ser maior que zero.")

    with Database() as db:
        try:
            db.execute(q("compra_produtos"), (ids,))
            nomes = dict(db.fetchall())
            faltando = [i for i in ids if i not in nomes]
            if faltando:
                raise HTTPException(422, f"Produto(s) não encontrado(s): {faltando}")
            fornecedor = None
            if body.fk_fornecedor:
                db.execute(q("compra_fornecedor"), (body.fk_fornecedor,))
                linha = db.fetchone()
                if not linha:
                    raise HTTPException(422, "Fornecedor não encontrado. Escolha outro.")
                fornecedor = linha[0]
            quando = _dt.combine(chegada, _dt.now().time()).replace(microsecond=0)
            fk_chegada = _id_tempo(db, quando)
            fk_venc = _id_tempo(db, _dt.combine(body.vencimento, _dt.min.time()))
            compra = _tipo_movimentacao(db, "Compra")
            for i in body.itens:
                db.execute(q("compra_movimentacao"), (fk_chegada, i.fk_produto, compra, body.fk_fornecedor,
                                                      i.quantidade, i.valor_unitario,
                                                      round(i.quantidade * i.valor_unitario, 2), quando))
            unidades = sum(i.quantidade for i in body.itens)
            historico = (body.descricao or "").strip() or (
                f"Compra de mercadoria{' - ' + fornecedor if fornecedor else ''} ({len(ids)} produto(s), {unidades} un.)")
            db.execute(q("compra_conta"), (fk_venc, body.fk_forma_pagamento, total, historico))
            id_transacao, numero = db.fetchone()
            db.commit()
        except HTTPException:
            db.rollback()
            raise
        except _errors.ForeignKeyViolation:
            db.rollback()
            raise HTTPException(422, "Fornecedor, produto ou forma de pagamento inexistente. Atualize a tela e escolha de novo.")
    return {"id_transacao": id_transacao, "numero_transacao": numero, "valor_total": total,
            "unidades": unidades, "produtos": len(ids), "historico": historico}
