from typing import Optional
from datetime import date
from enum import Enum
from fastapi import APIRouter, BackgroundTasks, HTTPException, Query
from pydantic import BaseModel, Field
from app.api.analytics import financeiro as analytics
from utils.cubos import atualizar_cubos
from utils.erros import traduzir_erro

router = APIRouter(prefix="/api/financeiro", tags=["Financeiro"])


# ─────────────────────────────────────────────
# Schemas (Pydantic)
# ─────────────────────────────────────────────

class TipoTransacao(str, Enum):
    credito = "Credito"
    debito = "Debito"


class StatusTransacao(str, Enum):
    prevista = "Prevista"
    confirmada = "Confirmada"
    paga = "Paga"
    cancelada = "Cancelada"


class FormaPagamentoEnum(str, Enum):
    debito = "Débito"
    credito = "Crédito"
    pix = "PIX"
    boleto = "Boleto"
    dinheiro = "Dinheiro"
    transferencia = "Transferência"


class TransacaoBody(BaseModel):
    numero_transacao: int
    data_pagamento: Optional[date] = None
    fk_forma_pagamento: Optional[int] = None
    tipo_transacao: TipoTransacao
    valor_total_transacao: float = Field(gt=0)
    status_transacao: StatusTransacao = StatusTransacao.prevista
    historico: Optional[str] = None


class FormaPagamentoBody(BaseModel):
    # Texto livre (ex.: Crediário). Precisa da migracao_v3.sql no banco que já existia.
    forma_pagamento: str = Field(min_length=2, max_length=50)
    ativo: bool = True


# ─────────────────────────────────────────────
# Analytics
# ─────────────────────────────────────────────

@router.get("/kpis")
def kpis(ano: int | None = Query(None), mes: int | None = Query(None, ge=1, le=12)):
    try:
        return analytics.get_kpis(ano=ano, mes=mes)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/receita-vs-despesa")
def receita_vs_despesa(ano: int | None = Query(None), mes: int | None = Query(None, ge=1, le=12)):
    try:
        return analytics.get_receita_vs_despesa(ano=ano, mes=mes)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/mix-pagamento")
def mix_pagamento(ano: int | None = Query(None), mes: int | None = Query(None, ge=1, le=12)):
    try:
        return analytics.get_mix_pagamento(ano=ano, mes=mes)
    except Exception as e:
        raise traduzir_erro(e)


# ─────────────────────────────────────────────
# Contas a receber e a pagar (painel operacional)
# ─────────────────────────────────────────────

class TipoConta(str, Enum):
    receber = "receber"
    pagar = "pagar"


class SituacaoConta(str, Enum):
    liquidadas = "liquidadas"  # pagas / recebidas (extrato)
    vencidas = "vencidas"
    hoje = "hoje"
    semana = "semana"
    abertas = "abertas"


class ContaBody(BaseModel):
    tipo: TipoConta
    descricao: str = Field(min_length=3, max_length=200)
    valor: float = Field(gt=0)
    vencimento: date
    fk_forma_pagamento: Optional[int] = None
    categoria: Optional[str] = None  # vazio = "Outras despesas" / "Outras receitas"


class BaixaBody(BaseModel):
    data_pagamento: Optional[date] = None  # vazio = hoje
    fk_forma_pagamento: Optional[int] = None


@router.get("/contas/resumo")
def contas_resumo():
    try:
        return analytics.resumo_contas()
    except Exception as e:
        raise traduzir_erro(e)


class ItemCompra(BaseModel):
    fk_produto: int
    quantidade: int = Field(gt=0)
    valor_unitario: float = Field(ge=0)


class CompraBody(BaseModel):
    fk_fornecedor: Optional[int] = None
    vencimento: date
    data_recebimento: Optional[date] = None  # vazio = hoje
    fk_forma_pagamento: Optional[int] = None
    descricao: Optional[str] = Field(None, max_length=200)
    itens: list[ItemCompra] = Field(min_length=1)


@router.post("/compras", status_code=201)
def registrar_compra(body: CompraBody, tarefas: BackgroundTasks):
    """Compra de mercadoria: conta a pagar (categoria Compra de mercadorias) + entrada no estoque."""
    try:
        r = analytics.registrar_compra(body)
        tarefas.add_task(atualizar_cubos)
        return r
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/contas/categorias")
def contas_categorias():
    return analytics.CATEGORIAS


@router.get("/dre")
def dre(ano: int | None = Query(None), mes: int | None = Query(None, ge=1, le=12)):
    try:
        return analytics.get_dre(ano=ano, mes=mes)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/contas")
def listar_contas(tipo: TipoConta = TipoConta.receber, situacao: SituacaoConta = SituacaoConta.vencidas,
                  page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                  de: Optional[date] = None, ate: Optional[date] = None, categoria: str = ""):
    if de and ate and de > ate:
        raise HTTPException(422, "A data inicial do filtro é depois da data final. Inverta as datas.")
    try:
        return analytics.listar_contas(tipo.value, situacao.value, page, page_size, de, ate, categoria)
    except Exception as e:
        raise traduzir_erro(e)


@router.post("/contas", status_code=201)
def criar_conta(body: ContaBody, tarefas: BackgroundTasks):
    try:
        resultado = analytics.criar_conta(body)
        tarefas.add_task(atualizar_cubos)
        return resultado
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/contas/{id}/baixa")
def baixar_conta(id: int, body: BaixaBody, tarefas: BackgroundTasks):
    try:
        resultado = analytics.baixar_conta(id, body)
        tarefas.add_task(atualizar_cubos)
        return resultado
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/contas/{id}/cancelar")
def cancelar_conta(id: int, tarefas: BackgroundTasks):
    try:
        resultado = analytics.cancelar_conta(id)
        tarefas.add_task(atualizar_cubos)
        return resultado
    except Exception as e:
        raise traduzir_erro(e)


# ─────────────────────────────────────────────
# CRUD — Transações
# ─────────────────────────────────────────────

@router.get("/transacoes")
def listar_transacoes(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)):
    try:
        return analytics.listar_transacoes(page, page_size)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/a-receber")
def a_receber(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)):
    try:
        return analytics.listar_a_receber(page, page_size)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/a-pagar")
def a_pagar(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)):
    try:
        return analytics.listar_a_pagar(page, page_size)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/transacoes/{id}")
def buscar_transacao(id: int):
    return analytics.buscar_transacao(id)


@router.post("/transacoes", status_code=201)
def criar_transacao(body: TransacaoBody):
    try:
        return analytics.criar_transacao(body)
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/transacoes/{id}")
def atualizar_transacao(id: int, body: TransacaoBody):
    return analytics.atualizar_transacao(id, body)


@router.delete("/transacoes/{id}")
def deletar_transacao(id: int):
    return analytics.deletar_transacao(id)


# ─────────────────────────────────────────────
# CRUD — Formas de Pagamento
# ─────────────────────────────────────────────

@router.get("/formas-pagamento")
def listar_formas_pagamento():
    try:
        return analytics.listar_formas_pagamento()
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/formas-pagamento/{id}")
def buscar_forma_pagamento(id: int):
    return analytics.buscar_forma_pagamento(id)


@router.post("/formas-pagamento", status_code=201)
def criar_forma_pagamento(body: FormaPagamentoBody):
    try:
        return analytics.criar_forma_pagamento(body)
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/formas-pagamento/{id}")
def atualizar_forma_pagamento(id: int, body: FormaPagamentoBody):
    return analytics.atualizar_forma_pagamento(id, body)


@router.delete("/formas-pagamento/{id}")
def deletar_forma_pagamento(id: int):
    return analytics.deletar_forma_pagamento(id)
