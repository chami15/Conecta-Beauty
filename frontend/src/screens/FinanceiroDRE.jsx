import { useState } from "react";
import { Card, KPI, AnalysisFilter, DreLine, ErrorState, LoadingState, useApi, fmt } from "../components/ui";
import { api } from "../api";
import { YEAR_OPTIONS, MONTH_OPTIONS, createAnalysisFilter, formatAnalysisWindow, toApiTimeParams } from "../utils/time";

// DRE simplificado: quanto entrou, quanto custou o que foi vendido e quanto sobrou depois das despesas
// lançadas em "Contas a pagar". Pedidos e contas cancelados não entram.

const nomeMes = (m) => MONTH_OPTIONS.find((o) => Number(o.value) === Number(m))?.label ?? m;

export default function FinanceiroDRE() {
  const [filter, setFilter] = useState(createAnalysisFilter(String(YEAR_OPTIONS[0] ?? "")));
  const params = toApiTimeParams(filter);
  const dre = useApi(() => api.financeiro.dre(params), [filter.scope, filter.year, filter.month]);
  const d = dre.data;

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 14, gap: 8, flexWrap: "wrap" }}>
        <span className="hint">Período: {formatAnalysisWindow(filter)} · pedidos e contas cancelados não entram</span>
        <AnalysisFilter value={filter} onChange={setFilter} yearOptions={YEAR_OPTIONS} />
      </div>

      {dre.loading && !d ? <LoadingState /> : dre.error ? <ErrorState msg={dre.error} onRetry={dre.reload} /> : (
        <>
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            <Card compact><KPI label="Receita total" value={fmt.brl(d.receita_total)} footnote="vendas + frete + outras receitas" /></Card>
            <Card compact><KPI label="Lucro bruto" value={fmt.brl(d.lucro_bruto)} footnote={`margem bruta ${fmt.pctRaw(d.margem_bruta)}`} /></Card>
            <Card compact><KPI label="Despesas" value={fmt.brl(d.despesas)} footnote="lançadas em contas a pagar" /></Card>
            <Card compact><KPI label="Resultado" value={fmt.brl(d.resultado)} footnote={`margem líquida ${fmt.pctRaw(d.margem_liquida)}`} /></Card>
          </div>

          <div className="grid grid-12" style={{ gap: 16 }}>
            <Card className="col-5" title="DRE simplificado" sub={formatAnalysisWindow(filter).toUpperCase()}>
              <DreLine label="Receita de vendas (produtos)" value={d.receita_produtos} indent />
              <DreLine label="Frete cobrado" value={d.frete} indent />
              {d.outras_receitas > 0 && <DreLine label="Outras receitas" value={d.outras_receitas} indent />}
              <DreLine label="Receita total" value={d.receita_total} bold />
              <DreLine label="(−) Custo das mercadorias vendidas (CMV)" value={-d.cmv} indent />
              <DreLine label={`Lucro bruto · ${fmt.pctRaw(d.margem_bruta)}`} value={d.lucro_bruto} bold pos={d.lucro_bruto >= 0} />
              {d.despesas_por_categoria.length === 0 ? (
                <div className="hint" style={{ padding: "9px 12px" }}>Nenhuma despesa lançada no período (lance em Contas a pagar).</div>
              ) : d.despesas_por_categoria.map((c) => (
                <DreLine key={c.categoria} label={`(−) ${c.categoria}`} value={-c.valor} indent />
              ))}
              <DreLine label={`Resultado · ${fmt.pctRaw(d.margem_liquida)}`} value={d.resultado} bold highlight={d.resultado >= 0} />
              <div className="hint" style={{ marginTop: 10 }}>
                CMV = quantidade vendida × custo unitário do produto no cadastro.
              </div>
            </Card>

            <Card className="col-7" title="Mês a mês" sub="RECEITA, CUSTO, DESPESAS E RESULTADO" flush>
              <div className="scroll-x" style={{ maxHeight: 460, overflowY: "auto" }}>
                <table className="table" data-testid="dre-mensal">
                  <thead>
                    <tr><th>Mês</th><th className="num">Receita</th><th className="num">CMV</th><th className="num">Lucro bruto</th><th className="num">Despesas</th><th className="num">Resultado</th></tr>
                  </thead>
                  <tbody>
                    {d.mensal.length === 0 ? (
                      <tr><td colSpan={6} style={{ padding: 30, textAlign: "center", color: "var(--fg-4)" }}>Sem movimento no período.</td></tr>
                    ) : [...d.mensal].reverse().map((x) => (
                      <tr key={`${x.ano}-${x.mes}`}>
                        <td>{nomeMes(x.mes)}/{x.ano}</td>
                        <td className="num">{fmt.brl(x.receita)}</td>
                        <td className="num">{fmt.brl(x.cmv)}</td>
                        <td className="num">{fmt.brl(x.lucro_bruto)}</td>
                        <td className="num">{fmt.brl(x.despesas)}</td>
                        <td className="num" style={{ color: x.resultado < 0 ? "var(--neg)" : "var(--pos)" }}>{fmt.brl(x.resultado)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
