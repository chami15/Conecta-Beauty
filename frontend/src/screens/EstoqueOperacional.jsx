import { useState } from "react";
import { I } from "../components/icons";
import { Card, KPI, Drawer, Field, ErrorCard, ErrorState, AvisoSucesso, LoadingState, Pagination, useApi, fmt, parseNum } from "../components/ui";
import { api } from "../api";

// Painel do dia do estoque: o que repor e quais entregas acompanhar.
// Análises (giro, correlação, mapa de calor) ficam no Power BI.

const hojeISO = () => new Date().toISOString().slice(0, 10);
const dataBR = (s) => (s ? new Date(`${s}T00:00:00`).toLocaleDateString("pt-BR") : "—");
const TOM_FRETE = { Aguardando: "warn", Coletado: "accent", "Em Trânsito": "accent" };

export default function EstoqueOperacional() {
  const [reload, setReload] = useState(0);
  const [aviso, setAviso] = useState(null);
  const [erro, setErro] = useState(null);
  const [repor, setRepor] = useState(null);
  const [pageFretes, setPageFretes] = useState(1);
  const recarregar = () => setReload((x) => x + 1);

  const kpis = useApi(() => api.estoque.kpis(), [reload]);
  const criticos = useApi(() => api.estoque.skusPontoCritico(), [reload]);
  const fretes = useApi(() => api.estoque.fretes.emAndamento(pageFretes, 10), [reload, pageFretes]);

  const mudarFrete = async (f, novo) => {
    if (["Devolvido", "Extraviado"].includes(novo) &&
      !window.confirm(`Marcar o frete do pedido #${f.numero_pedido} como ${novo}?`)) return;
    try {
      await api.estoque.fretes.mudarStatus(f.id, novo);
      setErro(null);
      setAviso(`Frete do pedido #${f.numero_pedido}: ${novo}.`);
      recarregar();
    } catch (e) { setAviso(null); setErro(e); }
  };

  const k = kpis.data || {};
  return (
    <>
      <AvisoSucesso texto={aviso} onClose={() => setAviso(null)} />
      {erro && <ErrorCard erro={erro} onClose={() => setErro(null)} />}

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <Card compact><KPI label="Itens em estoque" value={fmt.int(k.itens_em_estoque)} footnote={`${fmt.int(k.total_skus)} produtos`} /></Card>
        <Card compact><KPI label="Valor em estoque" value={fmt.brl(k.valor_em_estoque)} footnote="pelo custo de cadastro" /></Card>
        <Card compact><KPI label="Produtos para repor" value={fmt.int(criticos.data?.length)} footnote="no mínimo ou abaixo" /></Card>
        <Card compact><KPI label="Entregas em andamento" value={fmt.int(fretes.data?.total)} footnote={`${fmt.int(fretes.data?.atrasados)} atrasada(s)`} /></Card>
      </div>

      <div className="grid grid-12" style={{ gap: 16 }}>
        <Card className="col-5" title="Repor estoque" sub="PRODUTOS NO MÍNIMO OU ABAIXO · DO MAIS CRÍTICO" flush>
          {criticos.loading && !criticos.data ? <LoadingState /> : criticos.error ? <div style={{ padding: "0 20px 16px" }}><ErrorState msg={criticos.error} onRetry={criticos.reload} /></div> : (
            <div className="scroll-x">
              <table className="table" data-testid="tabela-repor">
                <thead><tr><th>Produto</th><th className="num">Saldo</th><th className="num">Mín.</th><th className="num">Comprar</th><th /></tr></thead>
                <tbody>
                  {criticos.data.length === 0 ? (
                    <tr><td colSpan={5} style={{ padding: 30, textAlign: "center", color: "var(--fg-4)" }}>Nada para repor agora.</td></tr>
                  ) : criticos.data.map((p) => (
                    <tr key={p.id_produto} data-produto={p.id_produto}>
                      <td>
                        <div>{p.nome_produto.trim()}</div>
                        <div className="hint">{p.nome_fornecedor || "sem fornecedor"}</div>
                      </td>
                      <td className="num" style={{ color: p.saldo_atual < p.estoque_min ? "var(--neg)" : "var(--warn)" }}>{p.saldo_atual}</td>
                      <td className="num">{p.estoque_min}</td>
                      <td className="num">{p.sugestao_compra}</td>
                      <td><button className="btn" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => setRepor(p)}><I.plus size={11} /> Entrada</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="col-7" title="Entregas em andamento" sub="FRETES AGUARDANDO, COLETADOS OU EM TRÂNSITO · PREVISÃO MAIS PRÓXIMA PRIMEIRO" flush>
          {fretes.loading && !fretes.data ? <LoadingState /> : fretes.error ? <div style={{ padding: "0 20px 16px" }}><ErrorState msg={fretes.error} onRetry={fretes.reload} /></div> : (
            <>
              <div className="scroll-x">
                <table className="table" data-testid="tabela-fretes">
                  <thead><tr><th>Pedido</th><th>Transportadora</th><th>Destino</th><th>Previsão</th><th>Status</th><th style={{ width: 200 }} /></tr></thead>
                  <tbody>
                    {fretes.data.data.length === 0 ? (
                      <tr><td colSpan={6} style={{ padding: 30, textAlign: "center", color: "var(--fg-4)" }}>Nenhuma entrega em andamento.</td></tr>
                    ) : fretes.data.data.map((f) => (
                      <tr key={f.id} data-frete={f.id}>
                        <td className="mono">#{f.numero_pedido}</td>
                        <td>{f.transportadora}</td>
                        <td>{f.destino}</td>
                        <td>
                          <div>{dataBR(f.previsao_entrega)}</div>
                          {f.dias_atraso > 0 && <span className="chip neg" style={{ marginTop: 3 }}>{f.dias_atraso} dia(s) de atraso</span>}
                        </td>
                        <td><span className={"chip " + (TOM_FRETE[f.status_frete] || "")}>{f.status_frete}</span></td>
                        <td>
                          <div className="row" style={{ gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                            {f.proximos_status.filter((s) => !["Devolvido", "Extraviado"].includes(s)).map((s) => (
                              <button key={s} className="btn" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => mudarFrete(f, s)}>
                                <I.arrowRight size={11} /> {s}
                              </button>
                            ))}
                            <select className="select-problema" aria-label="Registrar problema" value="" onChange={(e) => e.target.value && mudarFrete(f, e.target.value)}>
                              <option value="">Problema…</option>
                              {f.proximos_status.filter((s) => ["Devolvido", "Extraviado"].includes(s)).map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: "0 20px 16px" }}>
                <Pagination page={pageFretes} total={fretes.data.total} pageSize={10} onPage={setPageFretes} />
              </div>
            </>
          )}
        </Card>
      </div>

      {repor && (
        <EntradaDrawer
          produto={repor}
          onClose={() => setRepor(null)}
          onFeito={(qtd) => {
            setRepor(null);
            setErro(null);
            setAviso(`Entrada de ${qtd} un. de ${repor.nome_produto.trim()} registrada.`);
            recarregar();
          }}
        />
      )}
    </>
  );
}

function EntradaDrawer({ produto, onClose, onFeito }) {
  const tipos = useApi(() => api.estoque.tiposMovimentacao(), []);
  const [qtd, setQtd] = useState(String(produto.sugestao_compra));
  const [valor, setValor] = useState(produto.custo_unitario ? produto.custo_unitario.toFixed(2).replace(".", ",") : "");
  const [data, setData] = useState(hojeISO());
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    const q = Number(qtd);
    const v = parseNum(valor);
    if (!Number.isInteger(q) || q <= 0) return setErro("A quantidade precisa ser um número inteiro maior que zero.");
    if (Number.isNaN(v) || v < 0) return setErro("Informe o valor unitário pago (ex.: 129,90).");
    if (!data || data > hojeISO()) return setErro("Informe a data de chegada (não pode ser no futuro).");
    const compra = (tipos.data || []).find((t) => t.tipo === "Compra");
    if (!compra) return setErro("Tipo de movimentação \"Compra\" não encontrado. Avise o responsável pelo sistema.");
    setErro(null);
    setSalvando(true);
    try {
      await api.estoque.movimentacoes.create({
        data_movimentacao: data, fk_produto: produto.id_produto, fk_tipo_movimentacao: compra.id,
        fk_fornecedor: produto.id_fornecedor || null, quantidade: q, valor_unitario: v,
      });
      onFeito(q);
    } catch (e) { setErro(e); } finally { setSalvando(false); }
  };

  return (
    <Drawer open onClose={onClose} eyebrow="ENTRADA DE MERCADORIA (COMPRA)" title={produto.nome_produto.trim()}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn primary" data-testid="salvar-entrada" onClick={salvar} disabled={salvando}><I.check size={13} /> Registrar entrada</button>
      </>}>
      {erro && <ErrorCard erro={erro} onClose={() => setErro(null)} />}
      <div className="resumo-op" style={{ marginBottom: 16 }}>
        <div><span>Saldo atual</span><b>{produto.saldo_atual} un.</b></div>
        <div><span>Estoque mínimo / máximo</span><b>{produto.estoque_min} / {produto.estoque_max ?? "—"}</b></div>
        <div><span>Fornecedor</span><b>{produto.nome_fornecedor || "—"}</b></div>
      </div>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="Quantidade recebida" hint={`Sugestão: ${produto.sugestao_compra} (volta ao máximo).`}>
          <input data-testid="entrada-qtd" type="number" min="1" step="1" value={qtd} onChange={(e) => setQtd(e.target.value)} />
        </Field>
        <Field label="Valor unitário (R$)" hint="Custo pago por unidade.">
          <input data-testid="entrada-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </Field>
      </div>
      <Field label="Data de chegada"><input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} /></Field>
      <div className="resumo-op">
        <div className="total"><span>Total da compra</span><b>{fmt.brl((Number(qtd) || 0) * (parseNum(valor) || 0))}</b></div>
      </div>
    </Drawer>
  );
}
