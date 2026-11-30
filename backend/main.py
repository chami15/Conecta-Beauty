import asyncio
import json
import time
import traceback
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from app.api.routes import inicio, administrativo, financeiro, estoque, estatisticas, ml, vendas
from utils import mongo_logger
from utils.erros import traduzir_erro

TRACEBACK_MAX_CHARS = 4000


@asynccontextmanager
async def lifespan(app: FastAPI):
    mongo_logger.conectar()
    yield
    mongo_logger.desconectar()


app = FastAPI(
    title="Conecta Beauty API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# Mensagens dos campos inválidos (validação do FastAPI/Pydantic) em português.
_MSG_VALIDACAO = {
    "missing": "é obrigatório",
    "greater_than": "deve ser maior que {gt}",
    "greater_than_equal": "deve ser maior ou igual a {ge}",
    "less_than": "deve ser menor que {lt}",
    "less_than_equal": "deve ser menor ou igual a {le}",
    "too_short": "precisa de pelo menos {min_length} item(ns)",
    "too_long": "aceita no máximo {max_length} item(ns)",
    "string_too_short": "precisa de pelo menos {min_length} caractere(s)",
    "string_too_long": "aceita no máximo {max_length} caracteres",
    "enum": "deve ser um destes: {expected}",
    "int_parsing": "deve ser um número inteiro",
    "int_type": "deve ser um número inteiro",
    "int_from_float": "deve ser um número inteiro",
    "float_parsing": "deve ser um número",
    "float_type": "deve ser um número",
    "bool_parsing": "deve ser sim ou não",
    "date_from_datetime_parsing": "deve ser uma data válida (AAAA-MM-DD)",
    "date_parsing": "deve ser uma data válida (AAAA-MM-DD)",
    "datetime_parsing": "deve ser uma data e hora válidas",
    "datetime_from_date_parsing": "deve ser uma data e hora válidas",
    "json_invalid": "não é um JSON válido",
    "string_pattern_mismatch": "tem um valor que não é aceito",
}


def _campo(loc) -> str:
    partes = [str(p) for p in loc if p not in ("body", "query", "path")]
    nomes = []
    for p in partes:
        if p.isdigit():
            nomes.append(f"(item {int(p) + 1})")
        else:
            nomes.append(p.replace("fk_", "").replace("_", " "))
    return " ".join(nomes) or "requisição"


@app.exception_handler(RequestValidationError)
async def validacao_handler(request: Request, exc: RequestValidationError):
    problemas = []
    for err in exc.errors():
        modelo = _MSG_VALIDACAO.get(err.get("type"))
        ctx = {k: (int(v) if isinstance(v, float) and v.is_integer() else v) for k, v in (err.get("ctx") or {}).items()}
        try:
            msg = (modelo.format(**ctx) if modelo else err.get("msg")).replace(" or ", " ou ")
        except (KeyError, IndexError):
            msg = err.get("msg")
        problemas.append(f"{_campo(err.get('loc', []))}: {msg}")
    return JSONResponse(status_code=422, content={
        "detail": "Revise os campos: " + "; ".join(problemas) + ".",
        "campos": problemas,
    })


@app.exception_handler(Exception)
async def erro_geral_handler(request: Request, exc: Exception):
    erro = traduzir_erro(exc)
    return JSONResponse(status_code=erro.status_code, content={"detail": erro.detail})


@app.middleware("http")
async def log_tecnico_middleware(request: Request, call_next):
    inicio_ts = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception as exc:
        duracao_ms = (time.perf_counter() - inicio_ts) * 1000
        tb = traceback.format_exc()[-TRACEBACK_MAX_CHARS:]
        await asyncio.to_thread(
            mongo_logger.registrar_erro,
            request.method,
            request.url.path,
            500,
            duracao_ms,
            type(exc).__name__,
            tb,
        )
        raise

    duracao_ms = (time.perf_counter() - inicio_ts) * 1000

    if response.status_code >= 400:
        detail = f"HTTP {response.status_code}"
        body_bytes = b"".join([chunk async for chunk in response.body_iterator])
        # reconstroi a resposta porque o corpo so pode ser lido uma vez
        response = Response(
            content=body_bytes,
            status_code=response.status_code,
            headers=dict(response.headers),
            media_type=response.media_type,
        )
        try:
            detail_bruto = json.loads(body_bytes).get("detail", detail)
            # detail pode vir como lista/dict (ex.: erro de validacao 422 do FastAPI)
            detail = detail_bruto if isinstance(detail_bruto, str) else json.dumps(detail_bruto, ensure_ascii=False)
        except (json.JSONDecodeError, AttributeError):
            pass
        await asyncio.to_thread(
            mongo_logger.registrar_erro,
            request.method,
            request.url.path,
            response.status_code,
            duracao_ms,
            "HTTPError",
            detail,
        )
    else:
        await asyncio.to_thread(
            mongo_logger.registrar_requisicao,
            request.method,
            request.url.path,
            response.status_code,
            duracao_ms,
        )
    return response


app.include_router(inicio.router)
app.include_router(administrativo.router)
app.include_router(financeiro.router)
app.include_router(estoque.router)
app.include_router(estatisticas.router)
app.include_router(ml.router)
app.include_router(vendas.router)


@app.get("/health")
def health():
    return {"status": "ok"}
