import calendar
from datetime import date, timedelta

from utils.query_executor import executar_query

MESES_PT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]


def _time_params(ano=None, mes=None):
    return (ano, ano, mes, mes)


def get_kpis(ano=None, mes=None) -> dict:
    params = _time_params(ano, mes)
    faturamento = executar_query("inicio:total_faturamento", params=params)
    pedidos = executar_query("inicio:total_pedidos", params=params)
    ticket = executar_query("inicio:ticket_medio", params=params)
    clientes = executar_query("inicio:clientes_ativos", params=params)

    return {
        "faturamento_total": float(faturamento[0]["total_faturamento"]) if faturamento else 0.0,
        "total_pedidos": int(pedidos[0]["total_pedidos"]) if pedidos else 0,
        "pedidos_validos": int(pedidos[0]["pedidos_validos"] or 0) if pedidos else 0,
        "pedidos_todos": int(pedidos[0]["pedidos_todos"] or 0) if pedidos else 0,
        "ticket_medio": float(ticket[0]["ticket_medio"]) if ticket else 0.0,
        "clientes_ativos": int(clientes[0]["clientes_ativos"]) if clientes else 0,
    }


def get_faturamento_diario(ano=None, mes=None) -> list:
    rows = executar_query("inicio:faturamento_diario", params=_time_params(ano, mes))
    return [
        {"data": str(r["data"]), "faturamento": float(r["faturamento"])}
        for r in rows
    ]


def get_pedidos_por_status(ano=None, mes=None) -> list:
    rows = executar_query("inicio:pedidos_por_status", params=_time_params(ano, mes))
    return [
        {"status": r["status_pedido"], "quantidade": int(r["quantidade"])}
        for r in rows
    ]


def get_top5_produtos(ano=None, mes=None) -> list:
    rows = executar_query("inicio:top5_produtos", params=_time_params(ano, mes))
    return [
        {
            "produto": r["nome_produto"],
            "qtd_vendida": int(r["qtd_vendida"]),
            "faturamento": float(r["faturamento"]),
        }
        for r in rows
    ]


def _menos_um_ano(d: date) -> date:
    try:
        return d.replace(year=d.year - 1)
    except ValueError:  # 29/02
        return d.replace(year=d.year - 1, day=28)


def _periodo_saude(ano=None, mes=None, hoje: date | None = None):
    """Intervalo avaliado e o mesmo intervalo um ano antes. Período ainda em andamento vai só até hoje,
    para não comparar um ano parcial com um ano cheio. Sem ano: últimos 12 meses."""
    hoje = hoje or date.today()
    if ano and mes:
        ini = date(ano, mes, 1)
        fim = date(ano, mes, calendar.monthrange(ano, mes)[1])
        rotulo = f"{MESES_PT[mes - 1]}/{ano}"
    elif ano:
        ini, fim, rotulo = date(ano, 1, 1), date(ano, 12, 31), str(ano)
    else:
        ini, fim, rotulo = hoje - timedelta(days=364), hoje, "últimos 12 meses"
    fim = min(fim, hoje)
    return {"ini": ini, "fim": fim, "ini_ant": _menos_um_ano(ini), "fim_ant": _menos_um_ano(fim)}, rotulo


def _limitar(x: float) -> float:
    return max(0.0, min(100.0, x))


def _brl(v: float) -> str:
    if abs(v) >= 1_000_000:
        return f"R$ {v / 1_000_000:.2f} mi".replace(".", ",")
    if abs(v) >= 1_000:
        return f"R$ {v / 1_000:.1f} mil".replace(".", ",")
    return f"R$ {v:.0f}"


def _pct(v: float, sinal=False) -> str:
    return (f"{v:+.1f}%" if sinal else f"{v:.1f}%").replace(".", ",")


def get_saude_empresa(ano=None, mes=None) -> dict:
    """Índice de 0 a 100 de cinco indicadores do período escolhido (estoque é sempre a situação atual).
    Cada indicador tem uma régua simples; o geral é a média ponderada dos que têm dados."""
    p, rotulo = _periodo_saude(ano, mes)
    comp = []

    def add(chave, label, peso, score, detalhe):
        comp.append({"chave": chave, "label": label, "peso": peso,
                     "score": None if score is None else round(score, 1), "detalhe": detalhe})

    if p["fim"] < p["ini"]:  # período no futuro
        for chave, label, peso in (("vendas", "Vendas", 25), ("margem", "Margem", 25), ("estoque", "Estoque", 20),
                                   ("inadimplencia", "Inadimplência", 15), ("logistica", "Logística", 15)):
            add(chave, label, peso, None, "período ainda não começou")
        return {"score_geral": None, "periodo": rotulo, "componentes": comp}

    # Vendas: crescimento sobre o mesmo período do ano anterior. 0% = 50; +20% ou mais = 100; -20% ou menos = 0.
    r = executar_query("inicio:saude_vendas", params=p)[0]
    atual, anterior = float(r["faturamento_atual"]), float(r["faturamento_anterior"])
    if anterior > 0:
        cresc = (atual / anterior - 1) * 100
        add("vendas", "Vendas", 25, _limitar(50 + cresc * 2.5), f"{_pct(cresc, True)} sobre o mesmo período do ano anterior")
    elif atual > 0:
        add("vendas", "Vendas", 25, None, "sem vendas no ano anterior para comparar")
    else:
        add("vendas", "Vendas", 25, None, "sem vendas no período")

    # Margem líquida (receitas - todas as despesas) / receitas. 0% ou menos = 0; 30% ou mais = 100.
    r = executar_query("inicio:saude_margem", params=p)[0]
    receitas, despesas = float(r["receitas"]), float(r["despesas"])
    if receitas > 0:
        margem = (receitas - despesas) / receitas * 100
        add("margem", "Margem", 25, _limitar(margem / 30 * 100), f"margem líquida de {_pct(margem)}")
    else:
        add("margem", "Margem", 25, None, "sem receitas no período")

    # Estoque (hoje): % de produtos ativos acima do mínimo.
    r = executar_query("inicio:saude_estoque")[0]
    total, alerta = int(r["total_skus"]), int(r["skus_em_alerta"])
    if total > 0:
        add("estoque", "Estoque", 20, (total - alerta) / total * 100,
            f"hoje: {alerta} de {total} produtos no mínimo ou abaixo")
    else:
        add("estoque", "Estoque", 20, None, "sem produtos ativos")

    # Inadimplência: do que venceu no período, quanto não foi recebido. 0% = 100; 10% ou mais = 0.
    r = executar_query("inicio:saude_inadimplencia", params=p)[0]
    vencido, aberto = float(r["vencido_total"]), float(r["vencido_aberto"])
    if vencido > 0:
        taxa = aberto / vencido * 100
        add("inadimplencia", "Inadimplência", 15, _limitar(100 - taxa * 10),
            f"{_brl(aberto)} vencidos sem receber ({_pct(taxa)})")
    else:
        add("inadimplencia", "Inadimplência", 15, None, "nenhuma receita venceu no período")

    # Logística: fretes concluídos no prazo.
    r = executar_query("inicio:saude_logistica", params=p)[0]
    fretes, no_prazo = int(r["total_fretes"]), int(r["no_prazo"])
    if fretes > 0:
        add("logistica", "Logística", 15, no_prazo / fretes * 100,
            f"{no_prazo} de {fretes} entregas no prazo")
    else:
        add("logistica", "Logística", 15, None, "nenhuma entrega concluída no período")

    validos = [c for c in comp if c["score"] is not None]
    peso = sum(c["peso"] for c in validos)
    geral = sum(c["score"] * c["peso"] for c in validos) / peso if peso else None
    return {"score_geral": None if geral is None else round(geral, 1), "periodo": rotulo, "componentes": comp}
