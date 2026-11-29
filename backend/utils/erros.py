"""
Traduz erros do banco (psycopg2) em respostas HTTP com mensagem clara para quem usa a tela.

As rotas fazem `raise traduzir_erro(e)`. O texto técnico continua indo para o log
(middleware em main.py); o usuário recebe o que aconteceu e o que fazer.
"""
import logging

import psycopg2
from fastapi import HTTPException
from psycopg2 import errors

log = logging.getLogger("conecta.erros")


def _detalhe(e) -> str:
    diag = getattr(e, "diag", None)
    return (getattr(diag, "message_detail", None) or getattr(diag, "message_primary", None) or "").strip()


def traduzir_erro(e: Exception) -> HTTPException:
    if isinstance(e, HTTPException):
        return e

    if isinstance(e, errors.ForeignKeyViolation):
        detalhe = _detalhe(e)
        if "is still referenced" in detalhe:
            return HTTPException(409, "Este registro está em uso por outros dados (vendas, estoque ou transações) "
                                      "e não pode ser excluído. Se não for mais usado, marque-o como inativo.")
        return HTTPException(422, "Um dos itens escolhidos não existe mais (cliente, produto, categoria, "
                                  "fornecedor, localização ou forma de pagamento). Atualize a tela e escolha de novo.")
    if isinstance(e, errors.UniqueViolation):
        return HTTPException(409, "Já existe um registro com esses dados (por exemplo, o mesmo documento, nome ou número). "
                                  "Confira se ele já não foi cadastrado.")
    if isinstance(e, errors.NotNullViolation):
        coluna = getattr(getattr(e, "diag", None), "column_name", None) or "obrigatório"
        return HTTPException(422, f"Preencha o campo {coluna.replace('_', ' ').replace('fk ', '')}.")
    if isinstance(e, errors.CheckViolation):
        return HTTPException(422, "Algum valor está fora do permitido (por exemplo, número negativo ou status inválido). "
                                  "Revise os campos e tente de novo.")
    if isinstance(e, errors.RaiseException):  # mensagens dos triggers (ex.: estoque insuficiente)
        return HTTPException(422, getattr(getattr(e, "diag", None), "message_primary", None) or str(e))
    if isinstance(e, (errors.StringDataRightTruncation,)):
        return HTTPException(422, "Algum texto ficou maior do que o permitido. Encurte e tente de novo.")
    if isinstance(e, psycopg2.DataError):
        return HTTPException(422, "Algum valor está em formato inválido (data, número ou texto). Revise os campos.")
    if isinstance(e, (psycopg2.OperationalError, ConnectionError)):
        log.error("Banco indisponível: %s", e)
        return HTTPException(503, "Não foi possível falar com o banco de dados agora. Tente de novo em alguns "
                                  "segundos; se continuar, avise o responsável pelo sistema.")

    log.exception("Erro inesperado: %s", e)
    return HTTPException(500, "Erro inesperado no servidor. Tente de novo; se continuar, avise o responsável "
                              f"pelo sistema (detalhe técnico: {type(e).__name__}).")
