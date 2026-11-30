import { useState, useEffect } from "react";
import { I } from "../components/icons";
import { Card, KPI, Drawer, Field, ErrorCard, AvisoSucesso, ErrorState, LoadingState, Pagination, useApi, fmt, parseNum } from "../components/ui";
import { api } from "../api";
import CompraDrawer from "../components/CompraDrawer";

// Painel operacional do financeiro: o que receber e o que pagar, o que venceu e o que vence logo.
// Análises (DRE, receita x despesa, mix) ficam no Power BI.

const SITUACOES = [
  { id: "vencidas", label: "Vencidas" },
  { id: "hoje", label: "Vencem hoje" },
  { id: "semana", label: "Próximos 7 dias" },
  { id: "abertas", label: "Todas em aberto" },
  { id: "liquidadas", label: "Pagas / recebidas" },
];
const PAGE_SIZE = 15;
const hojeISO = () => new Date().toISOString().slice(0, 10);
const dataBR = (s) => (s ? new Date(`${s}T00:00:00`).toLocaleDateString("pt-BR") : "sem data");
const num = parseNum;

function Prazo({ dias }) {
  if (dias === null || dias === undefined) return <span className="chip">sem vencimento</span>;
  if (dias > 0) return <span className="chip neg">{dias} dia{dias > 1 ? "s" : ""} em atraso</span>;
  if (dias === 0) return <span className="chip warn">vence hoje</span>;
  return <span className="chip accent">em {-dias} dia{dias < -1 ? "s" : ""}</span>;
}

export default function FinanceiroContas() {
  const [tipo, setTipo] = useState("receber");
  const [situacao, setSituacao] = useState("vencidas");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [aviso, setAviso] = useState(null);
  const [erro, setErro] = useState(null);
  const [baixa, setBaixa] = useState(null);   // conta sendo baixada
  const [nova, setNova] = useState(false);
  const [compra, setCompra] = useState(false);
  const [periodo, setPeriodo] = useState({ de: "", ate: "" });
  const [categoria, setCategoria] = useState("");
  const periodoInvalido = periodo.de && periodo.ate && periodo.de > periodo.ate;

  const resumo = useApi(() => api.financeiro.contas.resumo(), [reload]);
  const contas = useApi(
    () => periodoInvalido
      ? Promise.reject(Object.assign(new Error("A data inicial é depois da data final. Ajuste o período."), { status: 422 }))
      : api.financeiro.contas.list(tipo, situacao, page, PAGE_SIZE, { de: periodo.de, ate: periodo.ate, categoria }),
    [tipo, situacao, page, reload, periodo.de, periodo.ate, categoria],
  );
  const categorias = useApi(() => api.financeiro.contas.categorias(), []);
  const formas = useApi(() => api.financeiro.formasPagamento.list(), []);
  useEffect(() => { setPage(1); }, [tipo, situacao, periodo.de, periodo.ate, categoria]);
  useEffect(() => { setCategoria(""); }, [tipo]);
  const liquidadas = situacao === "liquidadas";

  const r = resumo.data?.[tipo] || {};
  const recarregar = () => setReload((x) => x + 1);
  const verbo = tipo === "receber" ? "Receber" : "Pagar";

  const cancelar = async (c) => {
    if (!window.confirm(`Cancelar a conta "${c.historico || "#" + c.numero_transacao}" de ${fmt.brl(c.valor_total_transacao)}?`)) return;
    try {
      await api.financeiro.contas.cancelar(c.id);
      setErro(null);
      setAviso(`Conta #${c.numero_transacao} cancelada.`);
      recarregar();
    } catch (e) { setAviso(null); setErro(e); }
  };

  const cards = [
    { id: "vencidas", label: "Vencidas", qtd: r.vencidas_qtd, valor: r.vencidas_valor },
    { id: "hoje", label: "Vencem hoje", qtd: r.hoje_qtd, valor: r.hoje_valor },
    { id: "semana", label: "Próximos 7 dias", qtd: r.semana_qtd, valor: r.semana_valor },
    { id: "liquidadas", label: tipo === "receber" ? "Recebido no mês" : "Pago no mês", qtd: r.mes_qtd, valor: r.mes_valor, mes: true },
  ];

  return (
    <>
      <div className="row contas-topo" style={{ gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <div className="seg-contas" role="tablist">
          {["receber", "pagar"].map((t) => (
            <button key={t} role="tab" aria-selected={tipo === t} className={"btn " + (tipo === t ? "primary" : "ghost")}
              data-testid={`aba-${t}`} onClick={() => setTipo(t)}>
              {t === "receber" ? "A receber" : "A pagar"}
            </button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        {tipo === "pagar" && (
          <button className="btn" data-testid="nova-compra" onClick={() => setCompra(true)}>
            <I.box size={13} /> Nova compra de mercadoria
          </button>
        )}
        <button className="btn primary" data-testid="nova-conta" onClick={() => setNova(true)}>
          <I.plus size={13} stroke={2.2} /> Nova conta a {tipo}
        </button>
      </div>

      <AvisoSucesso texto={aviso} onClose={() => setAviso(null)} />
      {erro && <ErrorCard erro={erro} onClose={() => setErro(null)} />}

      {resumo.error ? <ErrorState msg={resumo.error} onRetry={resumo.reload} /> : (
        <div className="grid grid-4" style={{ marginBottom: 16 }}>
          {cards.map((c) => (
            <button key={c.id} className={"card-botao" + (situacao === c.id ? " ativo" : "")}
              onClick={() => {
                setSituacao(c.id);
                // "no mês": abre o extrato já filtrado do dia 1 até hoje
                setPeriodo(c.mes ? { de: hojeISO().slice(0, 8) + "01", ate: hojeISO() } : { de: "", ate: "" });
              }}
              data-testid={`card-${c.id}`}>
              <KPI label={c.mes ? c.label : `${c.label} · a ${tipo}`} value={fmt.brl(c.valor)} footnote={`${fmt.int(c.qtd)} conta(s)`} />
            </button>
          ))}
        </div>
      )}

      <Card
        title={liquidadas ? (tipo === "receber" ? "Extrato · valores recebidos" : "Extrato · contas pagas")
          : `Contas a ${tipo} · ${SITUACOES.find((s) => s.id === situacao)?.label.toLowerCase()}`}
        sub={tipo === "receber"
          ? "Receitas das vendas e outras entradas ainda não recebidas. Dê baixa quando o dinheiro entrar."
          : "Contas cadastradas para pagar (o custo das vendas não entra aqui). Dê baixa quando pagar."}
        flush
      >
        <div className="row" style={{ padding: "0 20px 12px", gap: 6, flexWrap: "wrap" }}>
          {SITUACOES.map((s) => (
            <button key={s.id} className={"btn " + (situacao === s.id ? "primary" : "ghost")} style={{ fontSize: 12, padding: "5px 10px" }}
              onClick={() => setSituacao(s.id)}>{s.label}</button>
          ))}
        </div>
        <div className="row filtros-contas" style={{ padding: "0 20px 12px", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label className="filtro-campo">De<input type="date" data-testid="filtro-de" value={periodo.de} onChange={(e) => setPeriodo((p) => ({ ...p, de: e.target.value }))} /></label>
          <label className="filtro-campo">Até<input type="date" data-testid="filtro-ate" value={periodo.ate} onChange={(e) => setPeriodo((p) => ({ ...p, ate: e.target.value }))} /></label>
          <label className="filtro-campo">Categoria
            <select data-testid="filtro-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Todas</option>
              {tipo === "receber" && <option value="Vendas">Vendas</option>}
              {tipo === "pagar" && <option value="Compra de mercadorias">Compra de mercadorias</option>}
              {(categorias.data?.[tipo] || []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          {(periodo.de || periodo.ate || categoria) && (
            <button className="btn ghost" style={{ fontSize: 12, padding: "6px 10px" }} onClick={() => { setPeriodo({ de: "", ate: "" }); setCategoria(""); }}>Limpar filtros</button>
          )}
        </div>
        {contas.loading && !contas.data ? <LoadingState /> : contas.error ? <div style={{ padding: "0 20px 16px" }}><ErrorState msg={contas.error} onRetry={contas.reload} /></div> : (
          <>
            <div className="scroll-x">
              <table className="table" data-testid="tabela-contas">
                <thead>
                  <tr>
                    <th>Nº</th><th>Descrição</th><th>Categoria</th><th>{liquidadas ? (tipo === "receber" ? "Recebido em" : "Pago em") : "Vencimento"}</th><th>{liquidadas ? "" : "Prazo"}</th><th>Forma</th>
                    <th className="num">Valor</th><th>Status</th><th style={{ width: 190 }} />
                  </tr>
                </thead>
                <tbody>
                  {contas.data.data.length === 0 ? (
                    <tr><td colSpan={9} style={{ padding: 40, textAlign: "center", color: "var(--fg-4)" }}>
                      Nenhuma conta {liquidadas ? (tipo === "receber" ? "recebida" : "paga") : `a ${tipo}`} com esses filtros.
                    </td></tr>
                  ) : contas.data.data.map((c) => (
                    <tr key={c.id} data-conta={c.id}>
                      <td className="mono" style={{ color: "var(--fg-3)" }}>#{c.numero_transacao}</td>
                      <td>{c.historico || "—"}</td>
                      <td style={{ color: "var(--fg-3)" }}>{c.categoria || "—"}</td>
                      <td>{dataBR(c.data_pagamento)}</td>
                      <td>{liquidadas ? null : <Prazo dias={c.dias_atraso} />}</td>
                      <td>{c.forma_pagamento || "—"}</td>
                      <td className="num">{fmt.brl(c.valor_total_transacao)}</td>
                      <td><span className={"chip " + (c.status_transacao === "Paga" ? "pos" : "")}>{c.status_transacao}</span></td>
                      <td>
                        {!liquidadas && <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                          <button className="btn" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => setBaixa(c)}>
                            <I.check size={11} /> {tipo === "receber" ? "Recebido" : "Pago"}
                          </button>
                          <button className="btn neg" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => cancelar(c)}>Cancelar</button>
                        </div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row" style={{ padding: "8px 20px 16px", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span className="hint">{fmt.int(contas.data.total)} conta(s) · {fmt.brl(contas.data.valor_total)}</span>
              <Pagination page={page} total={contas.data.total} pageSize={PAGE_SIZE} onPage={setPage} />
            </div>
          </>
        )}
      </Card>

      {baixa && (
        <BaixaDrawer
          conta={baixa}
          tipo={tipo}
          formas={formas.data || []}
          onClose={() => setBaixa(null)}
          onFeito={(c) => {
            setBaixa(null);
            setErro(null);
            setAviso(`Conta #${c.numero_transacao} marcada como ${tipo === "receber" ? "recebida" : "paga"} em ${dataBR(c.data_pagamento)}.`);
            recarregar();
          }}
        />
      )}
      {compra && (
        <CompraDrawer
          onClose={() => setCompra(false)}
          onFeito={(r) => {
            setCompra(false);
            setErro(null);
            setAviso(`Compra registrada: ${r.unidades} un. entraram no estoque e a conta #${r.numero_transacao} (${fmt.brl(r.valor_total)}) está em A pagar.`);
            setSituacao("abertas");
            recarregar();
          }}
        />
      )}
      {nova && (
        <NovaConta
          tipo={tipo}
          categorias={categorias.data?.[tipo] || []}
          formas={formas.data || []}
          onClose={() => setNova(false)}
          onCriada={(r, venc) => {
            setNova(false);
            setErro(null);
            setAviso(`Conta a ${tipo} #${r.numero_transacao} cadastrada, vencimento ${dataBR(venc)}.`);
            setSituacao(venc < hojeISO() ? "vencidas" : venc === hojeISO() ? "hoje" : "abertas");
            recarregar();
          }}
        />
      )}
    </>
  );
}

function BaixaDrawer({ conta, tipo, formas, onClose, onFeito }) {
  const [data, setData] = useState(hojeISO());
  const [forma, setForma] = useState(conta.fk_forma_pagamento ? String(conta.fk_forma_pagamento) : "");
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    if (!data) { setErro("Informe a data em que o dinheiro " + (tipo === "receber" ? "entrou." : "saiu.")); return; }
    if (data > hojeISO()) { setErro("A data do pagamento não pode ser no futuro."); return; }
    setSalvando(true);
    try {
      onFeito(await api.financeiro.contas.baixar(conta.id, { data_pagamento: data, fk_forma_pagamento: forma ? Number(forma) : null }));
    } catch (e) { setErro(e); } finally { setSalvando(false); }
  };
  return (
    <Drawer open onClose={onClose} eyebrow={tipo === "receber" ? "DAR BAIXA · RECEBIMENTO" : "DAR BAIXA · PAGAMENTO"}
      title={conta.historico || `Conta #${conta.numero_transacao}`}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Voltar</button>
        <button className="btn primary" data-testid="confirmar-baixa" onClick={salvar} disabled={salvando}>
          <I.check size={13} /> {tipo === "receber" ? "Confirmar recebimento" : "Confirmar pagamento"}
        </button>
      </>}>
      {erro && <ErrorCard erro={erro} onClose={() => setErro(null)} />}
      <div className="resumo-op" style={{ marginBottom: 16 }}>
        <div><span>Valor</span><b>{fmt.brl(conta.valor_total_transacao)}</b></div>
        <div><span>Vencimento</span><b>{dataBR(conta.data_pagamento)}</b></div>
      </div>
      <Field label={tipo === "receber" ? "Recebido em" : "Pago em"}>
        <input type="date" data-testid="data-baixa" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} />
      </Field>
      <Field label="Forma de pagamento" hint="Deixe como está se não mudou.">
        <select value={forma} onChange={(e) => setForma(e.target.value)}>
          <option value="">Manter a atual</option>
          {formas.map((f) => <option key={f.id} value={f.id}>{f.forma_pagamento}</option>)}
        </select>
      </Field>
    </Drawer>
  );
}

function NovaConta({ tipo, categorias, formas, onClose, onCriada }) {
  const [d, setD] = useState({ descricao: "", valor: "", vencimento: "", fk_forma_pagamento: "", categoria: "" });
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const set = (k) => (e) => setD((x) => ({ ...x, [k]: e.target.value }));

  const salvar = async () => {
    const valor = num(d.valor);
    if (d.descricao.trim().length < 3) return setErro("Descreva a conta (ex.: Aluguel dezembro, Fornecedor X).");
    if (!(valor > 0)) return setErro("Informe um valor maior que zero (ex.: 1250,90).");
    if (!d.vencimento) return setErro("Informe a data de vencimento.");
    if (tipo === "pagar" && !d.categoria) return setErro("Escolha a categoria (ex.: Folha de pagamento, Impostos). Ela é usada no DRE.");
    setErro(null);
    setSalvando(true);
    try {
      const r = await api.financeiro.contas.create({
        tipo, descricao: d.descricao.trim(), valor, vencimento: d.vencimento, categoria: d.categoria || null,
        fk_forma_pagamento: d.fk_forma_pagamento ? Number(d.fk_forma_pagamento) : null,
      });
      onCriada(r, d.vencimento);
    } catch (e) { setErro(e); } finally { setSalvando(false); }
  };

  return (
    <Drawer open onClose={onClose} eyebrow="NOVA CONTA" title={tipo === "receber" ? "Conta a receber" : "Conta a pagar"}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn primary" data-testid="salvar-conta" onClick={salvar} disabled={salvando}><I.check size={13} /> Cadastrar</button>
      </>}>
      {erro && <div data-testid="erro-conta"><ErrorCard erro={erro} onClose={() => setErro(null)} /></div>}
      <Field label="Descrição"><input data-testid="conta-descricao" value={d.descricao} onChange={set("descricao")}
        placeholder={tipo === "pagar" ? "Ex.: Folha de pagamento - dezembro" : "Ex.: Serviço de montagem - Studio Allure"} /></Field>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="Valor (R$)"><input data-testid="conta-valor" inputMode="decimal" value={d.valor} onChange={set("valor")} placeholder="0,00" /></Field>
        <Field label="Vencimento"><input data-testid="conta-vencimento" type="date" value={d.vencimento} onChange={set("vencimento")} /></Field>
      </div>
      <Field label="Categoria" hint={tipo === "pagar" ? "Usada no DRE para separar as despesas." : "Vendas entram sozinhas; aqui é para outras receitas."}>
        <select data-testid="conta-categoria" value={d.categoria} onChange={set("categoria")}>
          <option value="">{tipo === "pagar" ? "Selecione" : "Outras receitas"}</option>
          {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="Forma de pagamento" hint="Opcional.">
        <select data-testid="conta-forma" value={d.fk_forma_pagamento} onChange={set("fk_forma_pagamento")}>
          <option value="">Não definida</option>
          {formas.map((f) => <option key={f.id} value={f.id}>{f.forma_pagamento}</option>)}
        </select>
      </Field>
    </Drawer>
  );
}
