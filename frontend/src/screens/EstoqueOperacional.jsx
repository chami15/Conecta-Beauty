import { useState } from "react";
import { I } from "../components/icons";
import { Card, KPI, ErrorState, AvisoSucesso, LoadingState, BarList, useApi, fmt } from "../components/ui";
import { BarChart } from "../components/ChartComponents";
import { api } from "../api";
import CompraDrawer from "../components/CompraDrawer";

// Painel do dia do estoque: o que repor (com atalho para comprar), quanto entrou x saiu e o que mais sai.
// O status das entregas fica no pedido (tela de Vendas).

const POR_PAGINA = 5;
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

// Últimos N meses (inclui o atual), com zero nos meses sem movimento.
function serieMeses(dados, n = 6) {
  const porMes = Object.fromEntries((dados || []).map((d) => [d.mes.slice(0, 7), d]));
  const hoje = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - (n - 1 - i), 1);
    const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return { label: `${MESES[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, entradas: porMes[chave]?.entradas ?? 0, saidas: porMes[chave]?.saidas ?? 0 };
  });
}

export default function EstoqueOperacional({ onVerProdutos }) {
  const [reload, setReload] = useState(0);
  const [aviso, setAviso] = useState(null);
  const [comprar, setComprar] = useState(null);
  const [pagina, setPagina] = useState(0);
  const [dias, setDias] = useState(30);
  const recarregar = () => setReload((x) => x + 1);

  const kpis = useApi(() => api.estoque.kpis(), [reload]);
  const repor = useApi(() => api.estoque.saldos(1, 100, { situacao: "CRITICO" }), [reload]);
  const mensal = useApi(() => api.estoque.entradasSaidasMensal(6), [reload]);
  const top = useApi(() => api.estoque.topSaidas(dias, 5), [reload, dias]);

  const k = kpis.data || {};
  const lista = repor.data?.data || [];
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visiveis = lista.slice(pag * POR_PAGINA, pag * POR_PAGINA + POR_PAGINA);
  const serie = serieMeses(mensal.data, 6);
  const saidas30 = serie.length ? serie[serie.length - 1].saidas : 0;

  return (
    <>
      <AvisoSucesso texto={aviso} onClose={() => setAviso(null)} />

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <Card compact><KPI label="Itens em estoque" value={fmt.int(k.itens_em_estoque)} footnote={`${fmt.int(k.total_skus)} produtos`} /></Card>
        <Card compact><KPI label="Valor em estoque" value={fmt.brl(k.valor_em_estoque)} footnote="pelo custo de cadastro" /></Card>
        <button className="card-botao" data-testid="kpi-repor" onClick={() => onVerProdutos?.("CRITICO")} title="Ver a lista completa">
          <KPI label="Produtos para repor" value={fmt.int(lista.length)} footnote="no mínimo ou abaixo · clique para ver todos" />
        </button>
        <Card compact><KPI label="Saídas no mês" value={`${fmt.int(saidas30)} un.`} footnote="vendas, perdas e outras saídas" /></Card>
      </div>

      <div className="grid grid-12" style={{ gap: 16 }}>
        <Card className="col-5" title="Repor estoque" sub={`DO MAIS CRÍTICO · ${lista.length ? `${pag * POR_PAGINA + 1}–${Math.min((pag + 1) * POR_PAGINA, lista.length)} DE ${lista.length}` : "NADA A REPOR"}`}
          action={lista.length > POR_PAGINA && (
            <div className="row" style={{ gap: 4 }}>
              <button className="icon-btn" aria-label="Anteriores" data-testid="repor-anterior" disabled={pag === 0} onClick={() => setPagina(pag - 1)}><I.arrowLeft size={13} /></button>
              <button className="icon-btn" aria-label="Próximos" data-testid="repor-proximo" disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}><I.arrowRight size={13} /></button>
            </div>
          )}>
          {repor.loading && !repor.data ? <LoadingState /> : repor.error ? <ErrorState msg={repor.error} onRetry={repor.reload} /> : (
            lista.length === 0 ? <div className="hint" style={{ padding: "20px 0" }}>Nenhum produto no mínimo. Tudo certo por aqui.</div> : (
              <div className="repor-lista" data-testid="tabela-repor">
                {visiveis.map((p) => (
                  <div className="repor-item" key={p.id_produto} data-produto={p.id_produto}>
                    <div style={{ minWidth: 0 }}>
                      <div className="repor-nome">{p.nome_produto}</div>
                      <div className="hint">{p.nome_fornecedor || "sem fornecedor"} · saldo <b style={{ color: "var(--neg)" }}>{p.saldo_atual}</b> / mín. {p.estoque_min}</div>
                    </div>
                    <button className="btn" style={{ fontSize: 11, padding: "4px 8px", whiteSpace: "nowrap" }} onClick={() => setComprar(p)}>
                      <I.plus size={11} /> Comprar {p.sugestao_compra}
                    </button>
                  </div>
                ))}
              </div>
            )
          )}
        </Card>

        <Card className="col-7" title="Entradas x saídas" sub="UNIDADES POR MÊS · ÚLTIMOS 6 MESES">
          {mensal.loading && !mensal.data ? <LoadingState /> : mensal.error ? <ErrorState msg={mensal.error} onRetry={mensal.reload} /> : (
            <BarChart
              height={250}
              labels={serie.map((s) => s.label)}
              datasets={[
                { label: "Entradas", data: serie.map((s) => s.entradas), backgroundColor: "#22d47a" },
                { label: "Saídas", data: serie.map((s) => s.saidas), backgroundColor: "#ff5470" },
              ]}
              yFormat={(v) => `${fmt.int(v)} un`}
            />
          )}
        </Card>

        <Card className="col-12" title="Produtos que mais saíram" sub={`VENDAS MENOS DEVOLUÇÕES · ÚLTIMOS ${dias} DIAS`}
          action={(
            <div className="row" style={{ gap: 4 }}>
              {[30, 90, 365].map((d) => (
                <button key={d} className={"btn " + (dias === d ? "primary" : "ghost")} style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => setDias(d)}>
                  {d === 365 ? "1 ano" : `${d} dias`}
                </button>
              ))}
            </div>
          )}>
          {top.loading && !top.data ? <LoadingState /> : top.error ? <ErrorState msg={top.error} onRetry={top.reload} /> : (
            (top.data || []).length === 0 ? <div className="hint">Nenhuma venda no período.</div> : (
              <BarList showRank format={(v) => `${fmt.int(v)} un.`}
                items={top.data.map((t) => ({ label: t.nome_produto, value: t.quantidade }))} />
            )
          )}
        </Card>
      </div>

      {comprar && (
        <CompraDrawer
          produtoInicial={comprar}
          onClose={() => setComprar(null)}
          onFeito={(r) => {
            setComprar(null);
            setAviso(`Compra registrada: ${r.unidades} un. entraram no estoque; a conta de ${fmt.brl(r.valor_total)} está em Financeiro → A pagar.`);
            recarregar();
          }}
        />
      )}
    </>
  );
}
