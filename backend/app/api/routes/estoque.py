from typing import Optional
from datetime import date
from enum import Enum
from fastapi import APIRouter, BackgroundTasks, HTTPException, Query
from pydantic import BaseModel, Field
from app.api.analytics import estoque as analytics
from utils.cubos import atualizar_cubos
from utils.erros import traduzir_erro

router = APIRouter(prefix="/api/estoque", tags=["Estoque"])


# ─────────────────────────────────────────────
# Schemas (Pydantic)
# ─────────────────────────────────────────────

class StatusFrete(str, Enum):
    aguardando = "Aguardando"
    coletado = "Coletado"
    em_transito = "Em Trânsito"
    entregue = "Entregue"
    devolvido = "Devolvido"
    extraviado = "Extraviado"


class MovimentacaoBody(BaseModel):
    data_movimentacao: date
    fk_produto: int
    fk_tipo_movimentacao: int
    fk_fornecedor: Optional[int] = None
    quantidade: int = Field(gt=0)
    valor_unitario: float = Field(ge=0)


class FreteBody(BaseModel):
    numero_pedido: int
    data_envio: Optional[date] = None
    data_entrega: Optional[date] = None
    fk_transportadora: int
    fk_localizacao_origem: int
    fk_localizacao_destino: int
    peso_total_kg: float = Field(ge=0)
    volume_total_m3: Optional[float] = None
    distancia_km: Optional[float] = Field(None, ge=0)
    valor_frete: float = Field(ge=0)
    prazo_entrega_dias: Optional[int] = Field(None, ge=0)
    status_frete: StatusFrete = StatusFrete.aguardando
    dias_atraso: Optional[int] = Field(None, ge=0)
    houve_avaria: bool = False


class FreteUpdateBody(BaseModel):
    status_frete: StatusFrete
    dias_atraso: Optional[int] = Field(None, ge=0)
    houve_avaria: bool = False
    fk_transportadora: int
    peso_total_kg: float = Field(ge=0)
    valor_frete: float = Field(ge=0)
    prazo_entrega_dias: Optional[int] = Field(None, ge=0)


class TransportadoraBody(BaseModel):
    nome_transportadora: str = Field(min_length=2, max_length=200)
    cnpj: Optional[str] = None
    telefone: Optional[str] = None
    media_entrega: int = Field(7, ge=0)
    frete_kg_base: Optional[float] = Field(None, ge=0)
    adicional_volume: Optional[float] = Field(None, ge=0)
    ativo: bool = True


# ─────────────────────────────────────────────
# Analytics
# ─────────────────────────────────────────────

@router.get("/kpis")
def kpis():
    try:
        return analytics.get_kpis()
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/movimentacoes-por-dia")
def movimentacoes_por_dia(ano: int | None = Query(None), mes: int | None = Query(None, ge=1, le=12)):
    try:
        return analytics.get_movimentacoes_por_dia(ano=ano, mes=mes)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/performance-transportadoras")
def performance_transportadoras(ano: int | None = Query(None), mes: int | None = Query(None, ge=1, le=12)):
    try:
        return analytics.get_performance_transportadoras(ano=ano, mes=mes)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/skus-ponto-critico")
def skus_ponto_critico():
    try:
        return analytics.get_skus_ponto_critico()
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/calor-movimentacao")
def calor_movimentacao(ano: int | None = Query(None), mes: int | None = Query(None, ge=1, le=12)):
    try:
        return analytics.get_calor_movimentacao(ano=ano, mes=mes)
    except Exception as e:
        raise traduzir_erro(e)


# ─────────────────────────────────────────────
# Saldos SKUs
# ─────────────────────────────────────────────

class InventarioBody(BaseModel):
    fk_produto: int
    quantidade_contada: int = Field(ge=0)


@router.post("/inventario", status_code=201)
def ajustar_inventario(body: InventarioBody, tarefas: BackgroundTasks):
    """Contagem física do produto: o sistema grava a diferença como ajuste de inventário."""
    try:
        r = analytics.ajustar_inventario(body.fk_produto, body.quantidade_contada)
        tarefas.add_task(atualizar_cubos)
        return r
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/entradas-saidas-mensal")
def entradas_saidas_mensal(meses: int = Query(6, ge=1, le=24)):
    try:
        return analytics.entradas_saidas_mensal(meses)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/top-saidas")
def top_saidas(dias: int = Query(30, ge=1, le=365), limite: int = Query(5, ge=1, le=20)):
    try:
        return analytics.top_saidas(dias, limite)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/saldos")
def listar_saldos(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100), search: str = "",
                  situacao: str = Query("", pattern="^(|CRITICO|BAIXO|NORMAL|EXCESSO|critico|baixo|normal|excesso)$")):
    try:
        return analytics.listar_saldos(page, page_size, search, situacao)
    except Exception as e:
        raise traduzir_erro(e)


# ─────────────────────────────────────────────
# CRUD — Movimentações
# ─────────────────────────────────────────────

@router.get("/tipos-movimentacao")
def tipos_movimentacao():
    try:
        return analytics.get_tipos_movimentacao()
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/movimentacoes")
def listar_movimentacoes(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)):
    try:
        return analytics.listar_movimentacoes(page, page_size)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/movimentacoes/{id}")
def buscar_movimentacao(id: int):
    return analytics.buscar_movimentacao(id)


@router.post("/movimentacoes", status_code=201)
def criar_movimentacao(body: MovimentacaoBody, tarefas: BackgroundTasks):
    try:
        r = analytics.criar_movimentacao(body)
        tarefas.add_task(atualizar_cubos)
        return r
    except HTTPException:
        raise
    except Exception as e:
        raise traduzir_erro(e)


@router.delete("/movimentacoes/{id}")
def deletar_movimentacao(id: int):
    return analytics.deletar_movimentacao(id)


# ─────────────────────────────────────────────
# CRUD — Fretes
# ─────────────────────────────────────────────

class StatusFreteBody(BaseModel):
    status_frete: StatusFrete
    houve_avaria: Optional[bool] = None


@router.get("/fretes/em-andamento")
def fretes_em_andamento(page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100)):
    try:
        return analytics.fretes_em_andamento(page, page_size)
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/fretes/{id}/status")
def mudar_status_frete(id: int, body: StatusFreteBody, tarefas: BackgroundTasks):
    try:
        r = analytics.mudar_status_frete(id, body.status_frete.value, body.houve_avaria)
        tarefas.add_task(atualizar_cubos)
        return r
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/fretes")
def listar_fretes(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)):
    try:
        return analytics.listar_fretes(page, page_size)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/fretes/{id}")
def buscar_frete(id: int):
    return analytics.buscar_frete(id)


@router.post("/fretes", status_code=201)
def criar_frete(body: FreteBody):
    try:
        return analytics.criar_frete(body)
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/fretes/{id}")
def atualizar_frete(id: int, body: FreteUpdateBody):
    return analytics.atualizar_frete(id, body)


@router.delete("/fretes/{id}")
def deletar_frete(id: int):
    return analytics.deletar_frete(id)


# ─────────────────────────────────────────────
# CRUD — Transportadoras
# ─────────────────────────────────────────────

@router.get("/transportadoras")
def listar_transportadoras():
    try:
        return analytics.listar_transportadoras()
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/transportadoras/{id}")
def buscar_transportadora(id: int):
    return analytics.buscar_transportadora(id)


@router.post("/transportadoras", status_code=201)
def criar_transportadora(body: TransportadoraBody):
    try:
        return analytics.criar_transportadora(body)
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/transportadoras/{id}")
def atualizar_transportadora(id: int, body: TransportadoraBody):
    return analytics.atualizar_transportadora(id, body)


@router.delete("/transportadoras/{id}")
def deletar_transportadora(id: int):
    return analytics.deletar_transportadora(id)
