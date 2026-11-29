"""
Atualiza os cubos OLAP (materialized views) depois de uma gravação feita pelas telas.

Os cubos são uma "foto" dos dados: sem atualizar, uma venda nova só aparece no Power BI
(que lê cubo_vendas, cubo_dre...) depois do próximo REFRESH. Roda em segundo plano
(BackgroundTasks do FastAPI): a tela responde na hora e o refresh leva cerca de 1 segundo.
"""
import logging
import threading

from utils.db import Database

log = logging.getLogger("conecta.cubos")
_trava = threading.Lock()


def atualizar_cubos() -> None:
    # Duas gravações seguidas não disparam dois refresh ao mesmo tempo.
    if not _trava.acquire(blocking=False):
        return
    try:
        with Database() as db:
            db.execute("CALL atualizar_cubos_olap()")
            db.commit()
    except Exception as e:  # o dado já foi gravado; só o cubo fica para o próximo refresh
        log.warning("Não foi possível atualizar os cubos agora: %s", e)
    finally:
        _trava.release()
