import { useState, useEffect } from "react";
import { I } from "../components/icons";
import { Card, Drawer, Field, ErrorCard, ErrorState, AvisoSucesso, LoadingState, Pagination, StockLevel, useApi, fmt } from "../components/ui";
import { api } from "../api";
import CompraDrawer from "../components/CompraDrawer";

// Produtos em estoque: quanto tem de cada produto e o que fazer.
// O saldo muda sozinho com vendas (saída), compras (entrada) e cancelamentos (devolução).
// Aqui o funcionário compra o que falta ou corrige o saldo depois de contar a prateleira.

const SITUACOES = [
  { id: "", label: "Todos" },
  { id: "CRITICO", label: "Repor agora", tom: "neg" },
  { id: "BAIXO", label: "Baixo", tom: "warn" },
  { id: "NORMAL", label: "Normal", tom: "pos" },
  { id: "EXCESSO", label: "Excesso", tom: "accent" },
];
const ROTULO = { CRITICO: "Repor agora", BAIXO: "Baixo", NORMAL: "Normal", EXCESSO: "Excesso" };
const TOM = { CRITICO: "neg", BAIXO: "warn", NORMAL: "pos", EXCESSO: "accent" };
const PAGE = 15;

export default function EstoqueProdutos({ situacaoInicial = "" }) {
  const [situacao, setSituacao] = useState(situacaoInicial);
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [aviso, setAviso] = useState(null);
  const [comprar, setComprar] = useState(null);
  const [contar, setContar] = useState(null);

  useEffect(() => { const t = setTimeout(() => setBusca(texto.trim()), 300); return () => clearTimeout(t); }, [texto]);
  useEffect(() => { setPage(1); }, [situacao, busca]);
  const lista = useApi(() => api.estoque.saldos(page, PAGE, { situacao, search: busca }), [page, situacao, busca, reload]);
  const resumo = lista.data?.resumo_situacao || {};
  const recarregar = () => setReload((x) => x + 1);

  return (
    <>
      <AvisoSucesso texto={aviso} onClose={() => setAviso(null)} />
      <Card flush>
        <div style={{ padding: 16 }}>
          <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
            <div className="toolbar-search" style={{ flex: "1 1 260px" }}>
              <I.search size={14} />
              <input data-testid="busca-estoque" placeholder="Buscar produto, categoria ou fornecedor" value={texto} onChange={(e) => setTexto(e.target.value)} />
            </div>
            <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
              {SITUACOES.map((s) => (
                <button key={s.id || "todos"} className={"btn " + (situacao === s.id ? "primary" : "ghost")} style={{ fontSize: 12, padding: "5px 10px" }}
                  data-testid={`sit-${s.id || "todos"}`} onClick={() => setSituacao(s.id)}>
                  {s.label} <span style={{ opacity: 0.7 }}>{s.id ? fmt.int(resumo[s.id]) : fmt.int(Object.values(resumo).reduce((a, b) => a + b, 0))}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="hint" style={{ marginBottom: 10 }}>
            O saldo muda sozinho: venda tira, compra põe, cancelamento devolve. Use <b>Comprar</b> para repor (a conta vai para o Financeiro)
            e <b>Contagem</b> quando o número da prateleira for diferente do sistema.
          </div>

          {lista.loading && !lista.data ? <LoadingState /> : lista.error ? <ErrorState msg={lista.error} onRetry={lista.reload} /> : (
            <>
              <div className="scroll-x">
                <table className="table" data-testid="tabela-estoque">
                  <thead>
                    <tr><th>Produto</th><th className="num">Saldo</th><th className="num">Mín. / máx.</th><th style={{ width: 160 }}>Nível</th><th>Situação</th><th style={{ width: 190 }} /></tr>
                  </thead>
                  <tbody>
                    {lista.data.data.length === 0 ? (
                      <tr><td colSpan={6} style={{ padding: 40, textAlign: "center", color: "var(--fg-4)" }}>Nenhum produto com esses filtros.</td></tr>
                    ) : lista.data.data.map((p) => (
                      <tr key={p.id_produto} data-produto={p.id_produto}>
                        <td>
                          <div style={{ color: "var(--fg)" }}>{p.nome_produto}</div>
                          <div className="hint">{[p.categoria, p.nome_fornecedor].filter(Boolean).join(" · ") || "—"}</div>
                        </td>
                        <td className="num mono">{fmt.int(p.saldo_atual)}</td>
                        <td className="num mono" style={{ color: "var(--fg-3)" }}>{p.estoque_min} / {p.estoque_max ?? "—"}</td>
                        <td><StockLevel saldo={p.saldo_atual} min={p.estoque_min} max={p.estoque_max || p.estoque_min * 3 || 1} /></td>
                        <td><span className={"chip " + TOM[p.situacao]}>{ROTULO[p.situacao]}</span></td>
                        <td>
                          <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                            <button className="btn" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => setComprar(p)}><I.plus size={11} /> Comprar</button>
                            <button className="btn ghost" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => setContar(p)}>Contagem</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} total={lista.data.total} pageSize={PAGE} onPage={setPage} />
            </>
          )}
        </div>
      </Card>

      {comprar && (
        <CompraDrawer produtoInicial={comprar} onClose={() => setComprar(null)}
          onFeito={(r) => { setComprar(null); setAviso(`Compra registrada: ${r.unidades} un. no estoque; a conta de ${fmt.brl(r.valor_total)} está em Financeiro → A pagar.`); recarregar(); }} />
      )}
      {contar && (
        <ContagemDrawer produto={contar} onClose={() => setContar(null)}
          onFeito={(r) => { setContar(null); setAviso(`${r.produto}: saldo ajustado de ${r.saldo_anterior} para ${r.saldo_atual} (${r.diferenca > 0 ? "+" : ""}${r.diferenca}).`); recarregar(); }} />
      )}
    </>
  );
}

function ContagemDrawer({ produto, onClose, onFeito }) {
  const [contada, setContada] = useState("");
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const n = Number(contada);
  const valido = contada !== "" && Number.isInteger(n) && n >= 0;
  const diferenca = valido ? n - produto.saldo_atual : null;

  const salvar = async () => {
    if (!valido) return setErro("Informe quantas unidades você contou (número inteiro, 0 ou mais).");
    if (diferenca === 0) return setErro("A contagem é igual ao saldo do sistema: não há o que ajustar.");
    setErro(null);
    setSalvando(true);
    try { onFeito(await api.estoque.inventario({ fk_produto: produto.id_produto, quantidade_contada: n })); }
    catch (e) { setErro(e); } finally { setSalvando(false); }
  };

  return (
    <Drawer open onClose={onClose} eyebrow="CONTAGEM DE ESTOQUE" title={produto.nome_produto}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn primary" data-testid="salvar-contagem" onClick={salvar} disabled={salvando}><I.check size={13} /> Ajustar saldo</button>
      </>}>
      {erro && <ErrorCard erro={erro} onClose={() => setErro(null)} />}
      <div className="hint" style={{ marginBottom: 14 }}>
        Conte as unidades na prateleira e digite abaixo. O sistema grava a diferença como ajuste de inventário
        (aparece em Movimentações). Para entrada de mercadoria comprada, use <b>Comprar</b>.
      </div>
      <div className="resumo-op" style={{ marginBottom: 16 }}>
        <div><span>Saldo no sistema</span><b>{fmt.int(produto.saldo_atual)} un.</b></div>
      </div>
      <Field label="Quantidade contada">
        <input data-testid="contagem-qtd" type="number" min="0" step="1" value={contada} onChange={(e) => setContada(e.target.value)} autoFocus />
      </Field>
      {diferenca !== null && diferenca !== 0 && (
        <div className="resumo-op">
          <div className="total"><span>Ajuste</span><b style={{ color: diferenca > 0 ? "var(--pos)" : "var(--neg)" }}>{diferenca > 0 ? "+" : ""}{diferenca} un.</b></div>
        </div>
      )}
    </Drawer>
  );
}
