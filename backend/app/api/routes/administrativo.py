from typing import Optional
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from app.api.analytics import administrativo as analytics
from utils.db import Database
from utils.erros import traduzir_erro

router = APIRouter(prefix="/api/admin", tags=["Administrativo"])


# ─────────────────────────────────────────────
# Schemas (Pydantic)
# ─────────────────────────────────────────────

class ClienteBody(BaseModel):
    nome: str = Field(min_length=2, max_length=200)
    sexo: Optional[str] = None
    documento: Optional[str] = None
    fk_localizacao: Optional[int] = None
    telefone: Optional[str] = None
    endereco_completo: Optional[str] = None
    ativo: bool = True


class ProdutoBody(BaseModel):
    nome_produto: str = Field(min_length=2, max_length=200)
    descricao: Optional[str] = None
    id_categoria: Optional[int] = None
    id_fornecedor: Optional[int] = None
    custo_unitario: float = Field(ge=0)
    peso_kg: Optional[float] = Field(None, ge=0)
    altura_cm: Optional[float] = None
    largura_cm: Optional[float] = None
    profundidade_cm: Optional[float] = None
    estoque_min: int = Field(0, ge=0)
    estoque_max: Optional[int] = Field(None, ge=0)
    ativo: bool = True


class FornecedorBody(BaseModel):
    nome_fornecedor: str = Field(min_length=2, max_length=200)
    cnpj: Optional[str] = None
    telefone: Optional[str] = None
    id_localizacao: Optional[int] = None
    endereco_completo: Optional[str] = None
    ativo: bool = True


class CanalVendaBody(BaseModel):
    canal_venda: str = Field(min_length=2, max_length=200)
    tipo_canal: str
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


@router.get("/canais-por-venda")
def canais_por_venda(ano: int | None = Query(None), mes: int | None = Query(None, ge=1, le=12)):
    try:
        return analytics.get_canais_por_venda(ano=ano, mes=mes)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/clientes-por-regiao")
def clientes_por_regiao(ano: int | None = Query(None), mes: int | None = Query(None, ge=1, le=12)):
    try:
        return analytics.get_clientes_por_regiao(ano=ano, mes=mes)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/localizacoes")
def listar_localizacoes(search: str | None = Query(None), limit: int = Query(50, ge=1, le=200)):
    try:
        with Database() as conn:
            term = f"%{search.strip()}%" if search else None
            conn.execute(
                """
                SELECT id_localizacao, cidade, estado, regiao
                FROM geral.dim_localizacao
                WHERE (
                    %s IS NULL
                    OR cidade ILIKE %s
                    OR estado ILIKE %s
                    OR regiao ILIKE %s
                )
                ORDER BY cidade, estado, id_localizacao
                LIMIT %s
                """,
                (term, term, term, term, limit),
            )
            rows = conn.fetchall() or []
        return [
            {
                "id": row[0],
                "cidade": row[1],
                "estado": row[2],
                "regiao": row[3],
            }
            for row in rows
        ]
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/categorias")
def listar_categorias(search: str | None = Query(None), limit: int = Query(50, ge=1, le=200)):
    try:
        with Database() as conn:
            term = f"%{search.strip()}%" if search else None
            conn.execute(
                """
                SELECT id_categoria, categoria, subcategoria
                FROM administrativo.dim_categoria_produto
                WHERE (
                    %s IS NULL
                    OR categoria ILIKE %s
                    OR subcategoria ILIKE %s
                )
                ORDER BY categoria, subcategoria, id_categoria
                LIMIT %s
                """,
                (term, term, term, limit),
            )
            rows = conn.fetchall() or []
        return [
            {
                "id": row[0],
                "categoria": row[1],
                "subcategoria": row[2],
            }
            for row in rows
        ]
    except Exception as e:
        raise traduzir_erro(e)


@router.post("/atualizar-cubos")
def atualizar_cubos_olap():
    """Executa CALL atualizar_cubos_olap() para refrescar todas as Materialized Views."""
    try:
        with Database() as conn:
            conn.execute("CALL atualizar_cubos_olap()")
            conn.commit()
        return {
            "status": "ok",
            "cubos_atualizados": [
                "financeiro.cubo_vendas",
                "estoque.cubo_estoque",
                "financeiro.cubo_dre",
                "estoque.cubo_frete",
            ],
        }
    except Exception as e:
        raise traduzir_erro(e)


# ─────────────────────────────────────────────
# CRUD — Clientes
# ─────────────────────────────────────────────

@router.get("/estados")
def listar_estados():
    try:
        return analytics.listar_estados()
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/clientes")
def listar_clientes(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                 search: str = "", estado: str = "", ativo: str = Query("", pattern="^(|ativos|inativos)$")):
    try:
        return analytics.listar_clientes(page, page_size, busca=search, estado=estado, ativo=ativo)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/clientes/{id}")
def buscar_cliente(id: int):
    return analytics.buscar_cliente(id)


@router.post("/clientes", status_code=201)
def criar_cliente(body: ClienteBody):
    try:
        return analytics.criar_cliente(body)
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/clientes/{id}")
def atualizar_cliente(id: int, body: ClienteBody):
    return analytics.atualizar_cliente(id, body)


@router.delete("/clientes/{id}")
def deletar_cliente(id: int):
    return analytics.deletar_cliente(id)


# ─────────────────────────────────────────────
# CRUD — Produtos
# ─────────────────────────────────────────────

@router.get("/produtos")
def listar_produtos(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                 search: str = "", ativo: str = Query("", pattern="^(|ativos|inativos)$")):
    try:
        return analytics.listar_produtos(page, page_size, busca=search, ativo=ativo)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/produtos/{id}")
def buscar_produto(id: int):
    return analytics.buscar_produto(id)


@router.post("/produtos", status_code=201)
def criar_produto(body: ProdutoBody):
    try:
        return analytics.criar_produto(body)
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/produtos/{id}")
def atualizar_produto(id: int, body: ProdutoBody):
    return analytics.atualizar_produto(id, body)


@router.delete("/produtos/{id}")
def deletar_produto(id: int):
    return analytics.deletar_produto(id)


# ─────────────────────────────────────────────
# CRUD — Fornecedores
# ─────────────────────────────────────────────

@router.get("/fornecedores")
def listar_fornecedores(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                 search: str = "", estado: str = "", ativo: str = Query("", pattern="^(|ativos|inativos)$")):
    try:
        return analytics.listar_fornecedores(page, page_size, busca=search, estado=estado, ativo=ativo)
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/fornecedores/{id}")
def buscar_fornecedor(id: int):
    return analytics.buscar_fornecedor(id)


@router.post("/fornecedores", status_code=201)
def criar_fornecedor(body: FornecedorBody):
    try:
        return analytics.criar_fornecedor(body)
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/fornecedores/{id}")
def atualizar_fornecedor(id: int, body: FornecedorBody):
    return analytics.atualizar_fornecedor(id, body)


@router.delete("/fornecedores/{id}")
def deletar_fornecedor(id: int):
    return analytics.deletar_fornecedor(id)


# ─────────────────────────────────────────────
# CRUD — Canais de Venda
# ─────────────────────────────────────────────

@router.get("/canais")
def listar_canais():
    try:
        return analytics.listar_canais()
    except Exception as e:
        raise traduzir_erro(e)


@router.get("/canais/{id}")
def buscar_canal(id: int):
    return analytics.buscar_canal(id)


@router.post("/canais", status_code=201)
def criar_canal(body: CanalVendaBody):
    try:
        return analytics.criar_canal(body)
    except Exception as e:
        raise traduzir_erro(e)


@router.put("/canais/{id}")
def atualizar_canal(id: int, body: CanalVendaBody):
    return analytics.atualizar_canal(id, body)


@router.delete("/canais/{id}")
def deletar_canal(id: int):
    return analytics.deletar_canal(id)
