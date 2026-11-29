"""
geral.dim_tempo tem uma linha por data. Os cadastros procuram a data nela; se a data ainda não
existe (um vencimento no mês que vem, por exemplo), a data era gravada vazia ou o cadastro falhava.
garantir_datas() cria as datas que faltam antes do INSERT/UPDATE.
"""
from datetime import date, datetime

from utils.db import Database
from utils.sql_manager import sql_manager

MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto",
         "Setembro", "Outubro", "Novembro", "Dezembro"]
DIAS_SEMANA = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"]


def params_tempo(d: date) -> tuple:
    return (d, d.day, d.month, MESES[d.month - 1], (d.month - 1) // 3 + 1, d.year, DIAS_SEMANA[d.weekday()])


def garantir_datas(*datas) -> None:
    dias = {d.date() if isinstance(d, datetime) else d for d in datas if d}
    if not dias:
        return
    with Database() as db:
        sql = sql_manager.load_query("pedidos:inserir_tempo")
        for d in dias:
            db.execute(sql, params_tempo(d))
        db.commit()
