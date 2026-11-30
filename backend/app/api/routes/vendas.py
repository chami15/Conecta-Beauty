from datetime import date, datetime
from enum import Enum
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.api.analytics import vendas as analytics
from utils.cubos import atualizar_cubos
from utils.erros import traduzir_erro

router = APIRouter(prefix="/api/vendas", tags=["Vendas"])


# ─────────────────────────────────────────────
# Schemas (Pydantic)
# ─────────────────────────────────────────────

class StatusPedido(str, Enum):
    pendente = "Pendente"
    confirmado = "Confirmado"
    enviado = "Enviado"
    entregue = "Entregue"
    cancelado = "Cancelado"


class ItemBody(BaseModel):
    fk_produto: int
    quantidade: int = Field(gt=0)
    valor_unitario: float = Field(gt=0)


class PedidoBody(BaseModel):
    model_config = ConfigDict(use_enum_values=True)  # status chega como texto ("Confirmado")

    fk_cliente: int
    fk_canal_venda: int
    fk_forma_pagamento: int
    valor_frete: float = Field(0, ge=0)
    data_hora_pedido: Optional[datetime] = None  # vazio = agora
    itens: list[ItemBody] = Field(min_length=1)
    fk_transportadora: Optional[int] = None        # com transportadora o frete é calculado pelo sistema
    fk_localizacao_destino: Optional[int] = None   # vazio = cidade do cadastro do cliente


class ItemCotacao(BaseModel):
    fk_produto: int
    quantidade: int = Field(gt=0)


class CotacaoBody(BaseModel):
    fk_cliente: Optional[int] = None
    fk_localizacao_destino: Optional[int] = None
    itens: list[ItemCotacao] = Field(min_length=1)


class StatusBody(BaseModel):
    status_pedido: StatusPedido


# ─────────────────────────────────────────────
# Opções dos campos do formulário
# ─────────────────────────────────────────────

@router.get("/opcoes/clientes")
def opcoes_clientes(search: str = "", limit: int = Query(30, ge=1, le=100)):
    try:
        return analytics.opcoes_clientes(search.strip(), limit)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/opcoes/produtos")
def opcoes_produtos(search: str = "", limit: int = Query(30, ge=1, le=100)):
    try:
        return analytics.opcoes_produtos(search.strip(), limit)
    except Exception as e:
        raise traduzir_erro(e)


# ─────────────────────────────────────────────
# Pedidos
# ─────────────────────────────────────────────

@router.post("/frete/cotacao")
def cotar_frete(body: CotacaoBody):
    """Preço e prazo de cada transportadora ativa para os itens e a cidade de entrega."""
    try:
        return analytics.cotar_frete(body)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/pedidos")
def listar_pedidos(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                   status: Optional[str] = Query(None, pattern="^(Pendente|Confirmado|Enviado|Entregue|Cancelado|abertos)$"),
                   de: Optional[date] = None, ate: Optional[date] = None,
                   canal: Optional[int] = None, search: str = ""):
    if de and ate and de > ate:
        raise HTTPException(422, "A data inicial do filtro é depois da data final. Inverta as datas.")
    try:
        return analytics.listar_pedidos(page, page_size, status, de, ate, canal, search)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/pedidos/{numero}")
def buscar_pedido(numero: int):
    return analytics.buscar_pedido(numero)


@router.post("/pedidos", status_code=201)
def criar_pedido(body: PedidoBody, tarefas: BackgroundTasks):
    try:
        resultado = analytics.criar_pedido(body)
        tarefas.add_task(atualizar_cubos)  # a venda já aparece no Power BI no próximo refresh dele
        return resultado
    except HTTPException:
        raise
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/pedidos/{numero}/status")
def atualizar_status(numero: int, body: StatusBody, tarefas: BackgroundTasks):
    try:
        resultado = analytics.atualizar_status(numero, body.status_pedido.value)
        tarefas.add_task(atualizar_cubos)
        return resultado
    except HTTPException:
        raise
    except Exception as e:
        raise traduzir_erro(e)
