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
    return [{"id": r["id_forma_pagamento"], "forma_pagamento": r["forma_pagamento"]} for r in rows]


def buscar_forma_pagamento(id: int) -> dict:
    rows = executar_query("financeiro:buscar_forma_pagamento", params=(id,))
    if not rows:
        raise HTTPException(404, "Forma de pagamento não encontrada")
    return {"id": rows[0]["id_forma_pagamento"], "forma_pagamento": rows[0]["forma_pagamento"]}


def criar_forma_pagamento(data) -> dict:
    rows = executar_query(
        "financeiro:inserir_forma_pagamento",
        returning=True,
        params=(data.forma_pagamento,),
    )
    return {"id_forma_pagamento": rows[0]["id_forma_pagamento"]}


def atualizar_forma_pagamento(id: int, data) -> dict:
    rows = executar_query(
        "financeiro:atualizar_forma_pagamento",
        returning=True,
        params=(data.forma_pagamento, id),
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
        raise HTTPException(409, "Não é possível excluir: forma de pagamento possui registros vinculados")


# ─────────────────────────────────────────────
# Contas a receber e a pagar (painel operacional)
# ─────────────────────────────────────────────

TIPO_CONTA = {"receber": "Credito", "pagar": "Debito"}


def resumo_contas() -> dict:
    vazio = {k: 0 for k in ("vencidas_qtd", "vencidas_valor", "hoje_qtd", "hoje_valor",
                            "semana_qtd", "semana_valor", "abertas_qtd", "abertas_valor")}
    out = {"receber": dict(vazio), "pagar": dict(vazio)}
    for r in executar_query("financeiro:contas_resumo"):
        chave = "receber" if r["tipo_transacao"] == "Credito" else "pagar"
        out[chave] = {k: (float(r[k]) if k.endswith("_valor") else int(r[k])) for k in vazio}
    return out


def listar_contas(tipo: str, situacao: str, page: int, page_size: int) -> dict:
    t = TIPO_CONTA[tipo]
    filtro = (situacao,) * 4
    rows = executar_query("financeiro:listar_contas",
                          params=(t, *filtro, situacao, page_size, (page - 1) * page_size))
    total = executar_query("financeiro:total_contas", params=(t, *filtro))[0]
    return {
        "data": [{**fmt_transacao(r), "fk_forma_pagamento": r["fk_forma_pagamento"],
                  "dias_atraso": int(r["dias_atraso"]) if r["dias_atraso"] is not None else None} for r in rows],
        "total": int(total["total"]),
        "valor_total": float(total["valor"]),
        "page": page,
        "page_size": page_size,
    }


def criar_conta(data) -> dict:
    garantir_datas(data.vencimento)
    rows = executar_query("financeiro:inserir_conta", returning=True, params=(
        str(data.vencimento), data.fk_forma_pagamento, TIPO_CONTA[data.tipo], data.valor, data.descricao.strip()))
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
