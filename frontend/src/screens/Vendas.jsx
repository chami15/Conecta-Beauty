import { useState, useEffect, useMemo } from "react";
import { I } from "../components/icons";
import {
  Card, KPI, Drawer, Field, SearchSelect, LoadingState, ErrorState, ErrorCard, AvisoSucesso, Pagination, useApi, useBuscaRemota, fmt, parseNum,
} from "../components/ui";
import { api } from "../api";
import "../css/Vendas.css";

// Tela operacional: registrar vendas e acompanhar pedidos do dia a dia.
// A visão gerencial (análises, comparativos) fica no Power BI.

const STATUS = ["Pendente", "Confirmado", "Enviado", "Entregue", "Cancelado"];
const STATUS_TOM = { Pendente: "warn", Confirmado: "accent", Enviado: "accent", Entregue: "pos", Cancelado: "neg" };
const PAGE_SIZE = 15;

const itemVazio = () => ({ key: Math.random().toString(36).slice(2), fk_produto: "", quantidade: 1, valor_unitario: "" });
const vendaVazia = () => ({
  fk_cliente: "", fk_canal_venda: "", fk_forma_pagamento: "",
  valor_frete: "", data_hora_pedido: "", itens: [itemVazio()],
  entrega: "transportadora", fk_transportadora: "", fk_destino: "",
});
const num = (v) => {
  const n = parseNum(v);
  return Number.isFinite(n) ? n : 0;
};
const dataHora = (s) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

const StatusChip = ({ status }) => <span className={"chip " + (STATUS_TOM[status] || "")}>{status}</span>;

export default function Vendas() {
  const [statusFiltro, setStatusFiltro] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [novaAberta, setNovaAberta] = useState(false);
  const [detalhe, setDetalhe] = useState(null);
  const [aviso, setAviso] = useState(null);

  const [filtros, setFiltros] = useState({ de: "", ate: "", canal: "", busca: "" });
  const [busca, setBusca] = useState("");
  useEffect(() => { const t = setTimeout(() => setBusca(filtros.busca.trim()), 300); return () => clearTimeout(t); }, [filtros.busca]);
  const datasInvertidas = filtros.de && filtros.ate && filtros.de > filtros.ate;
  const canaisFiltro = useApi(() => api.admin.canais.list(), []);
  const pedidos = useApi(
    () => datasInvertidas
      ? Promise.reject(Object.assign(new Error("A data inicial é depois da data final. Ajuste o período."), { status: 422 }))
      : api.vendas.pedidos(page, PAGE_SIZE, statusFiltro, { de: filtros.de, ate: filtros.ate, canal: filtros.canal, search: busca }),
    [page, statusFiltro, reload, filtros.de, filtros.ate, filtros.canal, busca],
  );
  useEffect(() => { setPage(1); }, [statusFiltro, filtros.de, filtros.ate, filtros.canal, busca]);
  const temFiltro = filtros.de || filtros.ate || filtros.canal || filtros.busca;
  const setF = (k) => (e) => setFiltros((f) => ({ ...f, [k]: e.target.value }));

  const recarregar = () => setReload((r) => r + 1);
  const resumo = pedidos.data?.resumo_status || {};
  const emAberto = (resumo.Pendente || 0) + (resumo.Confirmado || 0) + (resumo.Enviado || 0);
  const valores = pedidos.data?.resumo_valores || {};

  const mudarStatus = async (numero, novo) => {
    if (novo === "Cancelado" && !window.confirm(`Cancelar o pedido #${numero}? Os itens voltam ao estoque e a receita é cancelada.`)) return;
    try {
      const atualizado = await api.vendas.status(numero, novo);
      setAviso({ tom: "pos", texto: `Pedido #${numero} agora está ${novo}.` });
      if (detalhe?.numero_pedido === numero) setDetalhe(atualizado);
      recarregar();
    } catch (e) {
      setAviso({ tom: "neg", erro: e });
    }
  };

  const abrirDetalhe = async (numero) => {
    try { setDetalhe(await api.vendas.pedido(numero)); } catch (e) { setAviso({ tom: "neg", erro: e }); }
  };

  return (
    <>
      <div className="screen-pad screen-anim">
        <div className="screen-header">
          <div>
            <div className="screen-eyebrow">Operação · dia a dia</div>
            <div className="screen-title">Vendas</div>
          </div>
          <button className="btn primary" data-testid="nova-venda" onClick={() => setNovaAberta(true)}>
            <I.plus size={13} stroke={2.2} /> Nova venda
          </button>
        </div>

        {aviso?.erro && <ErrorCard erro={aviso.erro} onClose={() => setAviso(null)} />}
        {aviso && !aviso.erro && <AvisoSucesso texto={aviso.texto} onClose={() => setAviso(null)} />}

        <div className="grid grid-5-op" style={{ marginBottom: 16 }}>
          {[
            { id: "abertos", label: "Pedidos em aberto", qtd: emAberto, nota: "pendentes + a enviar + em trânsito" },
            { id: "Pendente", label: "Pendentes", qtd: resumo.Pendente, nota: "aguardando confirmação" },
            { id: "Confirmado", label: "A enviar", qtd: resumo.Confirmado, nota: "confirmados, ainda não enviados" },
            { id: "Enviado", label: "Em trânsito", qtd: resumo.Enviado, nota: "enviados, aguardando entrega" },
            { id: "Entregue", label: "Entregues", qtd: resumo.Entregue, valor: valores.Entregue, nota: "concluídos e pagos" },
          ].map((c) => (
            <button key={c.id} className={"card-botao" + (statusFiltro === c.id ? " ativo" : "")} data-testid={`card-${c.id}`}
              onClick={() => setStatusFiltro(statusFiltro === c.id ? "" : c.id)} title="Clique para filtrar a lista">
              <KPI label={c.label} value={c.valor !== undefined ? fmt.brl(c.valor) : fmt.int(c.qtd)}
                footnote={c.valor !== undefined ? `${fmt.int(c.qtd)} pedido(s) · ${c.nota}` : c.nota} />
            </button>
          ))}
        </div>

        <Card
          title="Pedidos"
          sub="Mais recentes primeiro. Avance o status conforme o pedido anda; cancelar devolve os itens ao estoque."
          flush
        >
          <div className="row filtros-pedidos" style={{ padding: "0 20px 12px", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <label className="filtro-campo">Buscar<input data-testid="busca-pedido" placeholder="Cliente ou nº do pedido" value={filtros.busca} onChange={setF("busca")} /></label>
            <label className="filtro-campo">De<input type="date" data-testid="pedidos-de" value={filtros.de} onChange={setF("de")} /></label>
            <label className="filtro-campo">Até<input type="date" data-testid="pedidos-ate" value={filtros.ate} onChange={setF("ate")} /></label>
            <label className="filtro-campo">Canal
              <select data-testid="pedidos-canal" value={filtros.canal} onChange={setF("canal")}>
                <option value="">Todos</option>
                {(canaisFiltro.data || []).map((c) => <option key={c.id} value={c.id}>{c.canal_venda}</option>)}
              </select>
            </label>
            {temFiltro && <button className="btn ghost" style={{ fontSize: 12, padding: "6px 10px" }} onClick={() => setFiltros({ de: "", ate: "", canal: "", busca: "" })}>Limpar filtros</button>}
          </div>
          <div className="row filtro-status" style={{ padding: "0 20px 12px", gap: 6, flexWrap: "wrap" }}>
            {["", ...STATUS].map((s) => (
              <button
                key={s || "todos"}
                className={"btn " + (statusFiltro === s ? "primary" : "ghost")}
                style={{ fontSize: 12, padding: "5px 10px" }}
                onClick={() => setStatusFiltro(s)}
              >
                {s || "Todos"} <span style={{ opacity: 0.7 }}>{s ? fmt.int(resumo[s]) : fmt.int(Object.values(resumo).reduce((a, b) => a + b, 0))}</span>
              </button>
            ))}
          </div>
          {pedidos.loading && !pedidos.data ? <LoadingState /> : pedidos.error ? <ErrorState msg={pedidos.error} onRetry={pedidos.reload} /> : (
            <>
              <div className="scroll-x">
                <table className="table" data-testid="tabela-pedidos">
                  <thead>
                    <tr>
                      <th>Nº</th><th>Data</th><th>Cliente</th><th>Canal</th><th>Pagamento</th>
                      <th className="num">Un.</th><th className="num">Total</th><th>Status</th><th style={{ width: 210 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {pedidos.data.data.length === 0 ? (
                      <tr><td colSpan={9} style={{ padding: 40, textAlign: "center", color: "var(--fg-4)" }}>Nenhum pedido.</td></tr>
                    ) : pedidos.data.data.map((p) => (
                      <tr key={p.numero_pedido} data-pedido={p.numero_pedido}>
                        <td className="mono"><a className="link-op" onClick={() => abrirDetalhe(p.numero_pedido)}>#{p.numero_pedido}</a></td>
                        <td>{dataHora(p.data_hora_pedido)}</td>
                        <td>{p.cliente}</td>
                        <td>{p.canal_venda}</td>
                        <td>{p.forma_pagamento}</td>
                        <td className="num">{p.qtd_itens}</td>
                        <td className="num">{fmt.brl(p.valor_total + (p.valor_frete || 0))}</td>
                        <td><StatusChip status={p.status_pedido} /></td>
                        <td>
                          <AcoesStatus pedido={p} onMudar={mudarStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: "0 20px 16px" }}>
                <Pagination page={page} total={pedidos.data.total} pageSize={PAGE_SIZE} onPage={setPage} />
              </div>
            </>
          )}
        </Card>
      </div>

      {novaAberta && (
        <NovaVenda
          onClose={() => setNovaAberta(false)}
          onCriada={(r) => {
            setNovaAberta(false);
            setStatusFiltro("");
            setPage(1);
            setAviso({ tom: "pos", texto: `Pedido #${r.numero_pedido} registrado: ${r.qtd_itens} un., ${fmt.brl(r.valor_total + r.valor_frete)} (${r.status_pedido})${r.transportadora ? ` · ${r.transportadora}, ${r.prazo_dias} dia(s)` : ""}.` });
            recarregar();
          }}
        />
      )}

      <Drawer open={!!detalhe} onClose={() => setDetalhe(null)} eyebrow="PEDIDO" title={detalhe ? `#${detalhe.numero_pedido}` : ""} width={520}>
        {detalhe && <DetalhePedido pedido={detalhe} onMudar={mudarStatus} />}
      </Drawer>
    </>
  );
}

function AcoesStatus({ pedido, onMudar }) {
  const avancar = pedido.proximos_status.filter((s) => s !== "Cancelado");
  const podeCancelar = pedido.proximos_status.includes("Cancelado");
  if (!avancar.length && !podeCancelar) return <span className="hint">status final</span>;
  return (
    <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
      {avancar.map((s) => (
        <button key={s} className="btn" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => onMudar(pedido.numero_pedido, s)}>
          <I.arrowRight size={11} /> {s}
        </button>
      ))}
      {podeCancelar && (
        <button className="btn neg" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => onMudar(pedido.numero_pedido, "Cancelado")}>
          Cancelar
        </button>
      )}
    </div>
  );
}

function DetalhePedido({ pedido, onMudar }) {
  const total = pedido.valor_total + (pedido.valor_frete || 0);
  return (
    <>
      <div className="grid grid-2" style={{ gap: 12, marginBottom: 16 }}>
        <Field label="Cliente"><div>{pedido.cliente}</div></Field>
        <Field label="Data"><div>{dataHora(pedido.data_hora_pedido)}</div></Field>
        <Field label="Canal"><div>{pedido.canal_venda}</div></Field>
        <Field label="Pagamento"><div>{pedido.forma_pagamento}</div></Field>
        <Field label="Status"><div><StatusChip status={pedido.status_pedido} /></div></Field>
      </div>
      <table className="table" style={{ marginBottom: 16 }}>
        <thead><tr><th>#</th><th>Produto</th><th className="num">Qtd</th><th className="num">Unit.</th><th className="num">Total</th></tr></thead>
        <tbody>
          {pedido.itens.map((i) => (
            <tr key={i.numero_item}>
              <td>{i.numero_item}</td><td>{i.nome_produto}</td><td className="num">{i.quantidade}</td>
              <td className="num">{fmt.brl(i.valor_unitario)}</td><td className="num">{fmt.brl(i.valor_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pedido.frete ? (
        <div className="resumo-op" style={{ marginBottom: 12 }}>
          <div><span>Transportadora</span><b>{pedido.frete.transportadora}</b></div>
          <div><span>Destino</span><b>{pedido.frete.destino || "—"}</b></div>
          <div><span>Status da entrega</span><b>{pedido.frete.status_frete}</b></div>
          <div><span>Prazo</span><b>{pedido.frete.prazo_dias} dia(s){pedido.frete.data_envio ? ` · enviado ${new Date(pedido.frete.data_envio + "T00:00:00").toLocaleDateString("pt-BR")}` : ""}</b></div>
        </div>
      ) : <div className="hint" style={{ marginBottom: 12 }}>Sem transportadora (retirada na loja ou frete manual).</div>}
      <ResumoValores itens={pedido.valor_total} frete={pedido.valor_frete} total={total} />
      <div style={{ marginTop: 16 }}><AcoesStatus pedido={pedido} onMudar={onMudar} /></div>
    </>
  );
}

const ResumoValores = ({ itens, frete, total, custo }) => (
  <div className="resumo-op">
    <div><span>Itens</span><b>{fmt.brl(itens)}</b></div>
    <div><span>Frete</span><b>{fmt.brl(frete)}</b></div>
    {custo !== undefined && <div title="Quanto sobra da venda dos produtos depois de pagar o custo deles (sem frete e sem despesas)."><span>Lucro bruto (venda − custo dos produtos)</span><b className={itens - custo >= 0 ? "pos" : "neg"}>{fmt.brl(itens - custo)}{itens > 0 ? ` (${fmt.pctRaw(((itens - custo) / itens) * 100)})` : ""}</b></div>}
    <div className="total"><span>Total do pedido</span><b data-testid="total-pedido">{fmt.brl(total)}</b></div>
  </div>
);

function NovaVenda({ onClose, onCriada }) {
  const [venda, setVenda] = useState(vendaVazia);
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const canais = useApi(() => api.admin.canais.list(), []);
  const formas = useApi(() => api.financeiro.formasPagamento.list(), []);
  const clientes = useBuscaRemota((t) => api.vendas.clientes(t).then((l) => l.map((c) => ({ ...c, id: c.id_cliente }))));
  const produtos = useBuscaRemota((t) => api.vendas.produtos(t).then((l) => l.map((p) => ({ ...p, id: p.id_produto }))));
  const cidades = useBuscaRemota((t) => api.admin.localizacoes(t, 30));
  const [cotacao, setCotacao] = useState(null);
  const [cotErro, setCotErro] = useState(null);
  const [cotando, setCotando] = useState(false);
  const [trocarDestino, setTrocarDestino] = useState(false);
  const porTransportadora = venda.entrega === "transportadora";

  // Cotação automática: muda cliente, destino ou itens -> recalcula o frete de cada transportadora.
  const itensCotacao = venda.itens
    .filter((i) => i.fk_produto && Math.trunc(num(i.quantidade)) > 0)
    .map((i) => ({ fk_produto: Number(i.fk_produto), quantidade: Math.trunc(num(i.quantidade)) }));
  const chaveCotacao = JSON.stringify([venda.fk_cliente, venda.fk_destino, itensCotacao]);
  useEffect(() => {
    if (!porTransportadora || !venda.fk_cliente || itensCotacao.length === 0) { setCotacao(null); setCotErro(null); return undefined; }
    let ativo = true;
    setCotando(true);
    const t = setTimeout(async () => {
      try {
        const c = await api.vendas.cotarFrete({
          fk_cliente: Number(venda.fk_cliente),
          fk_localizacao_destino: venda.fk_destino ? Number(venda.fk_destino) : null,
          itens: itensCotacao,
        });
        if (!ativo) return;
        setCotacao(c);
        setCotErro(null);
        setVenda((v) => (c.opcoes.some((o) => String(o.fk_transportadora) === String(v.fk_transportadora))
          ? v : { ...v, fk_transportadora: c.opcoes[0] ? String(c.opcoes[0].fk_transportadora) : "" }));
      } catch (e) {
        if (!ativo) return;
        setCotacao(null);
        setCotErro(e);
        if (e.status === 422 && /cidade/i.test(e.message)) setTrocarDestino(true);
      } finally {
        if (ativo) setCotando(false);
      }
    }, 400);
    return () => { ativo = false; clearTimeout(t); };
  }, [chaveCotacao, porTransportadora]);
  const opcaoEscolhida = cotacao?.opcoes.find((o) => String(o.fk_transportadora) === String(venda.fk_transportadora));
  const freteAtual = porTransportadora ? (opcaoEscolhida?.valor_frete ?? 0) : num(venda.valor_frete);

  const set = (k) => (e) => setVenda((v) => ({ ...v, [k]: e?.target ? e.target.value : e }));
  const setItem = (key, campo, valor) => setVenda((v) => ({
    ...v, itens: v.itens.map((i) => (i.key === key ? { ...i, [campo]: valor } : i)),
  }));
  const escolherProduto = (key, id) => {
    const p = produtos.porId(id);
    setVenda((v) => ({
      ...v,
      itens: v.itens.map((i) => (i.key === key ? { ...i, fk_produto: id, valor_unitario: p ? p.preco_sugerido.toFixed(2).replace(".", ",") : i.valor_unitario } : i)),
    }));
  };

  const contas = useMemo(() => {
    let itens = 0; let custo = 0;
    venda.itens.forEach((i) => {
      const q = Math.trunc(num(i.quantidade));
      itens += q * num(i.valor_unitario);
      const p = produtos.porId(i.fk_produto);
      if (p) custo += q * p.custo_unitario;
    });
    return { itens, custo, frete: freteAtual, total: itens + freteAtual };
  }, [venda, freteAtual]);

  // Mesmas regras do backend, para avisar antes de enviar.
  const validar = () => {
    if (!venda.fk_cliente) return "Escolha o cliente.";
    if (!venda.fk_canal_venda) return "Escolha o canal de venda.";
    if (!venda.fk_forma_pagamento) return "Escolha a forma de pagamento.";
    if (porTransportadora) {
      if (cotando) return "Aguarde: calculando o frete.";
      if (!opcaoEscolhida) return "Escolha a transportadora (ou marque Retirada na loja).";
    } else {
      if (String(venda.valor_frete).trim() && Number.isNaN(parseNum(venda.valor_frete))) return "Frete inválido: use só números (ex.: 25,90).";
      if (num(venda.valor_frete) < 0) return "O frete não pode ser negativo.";
    }
    const vistos = new Set();
    for (const [n, i] of venda.itens.entries()) {
      const rotulo = `Item ${n + 1}`;
      if (!i.fk_produto) return `${rotulo}: escolha o produto.`;
      if (vistos.has(String(i.fk_produto))) return `${rotulo}: produto repetido, junte as quantidades num item só.`;
      vistos.add(String(i.fk_produto));
      const q = num(i.quantidade);
      if (!Number.isInteger(q) || q <= 0) return `${rotulo}: a quantidade precisa ser um número inteiro maior que zero.`;
      if (Number.isNaN(parseNum(i.valor_unitario))) return `${rotulo}: preço inválido, use só números (ex.: 129,90).`;
      if (num(i.valor_unitario) <= 0) return `${rotulo}: o preço precisa ser maior que zero.`;
      const p = produtos.porId(i.fk_produto);
      if (p && q > p.saldo_atual) return `${rotulo}: só há ${p.saldo_atual} em estoque de ${p.nome_produto.trim()}.`;
    }
    return null;
  };

  const salvar = async () => {
    const problema = validar();
    if (problema) { setErro(problema); return; }
    setErro(null);
    setSalvando(true);
    try {
      const r = await api.vendas.criar({
        fk_cliente: Number(venda.fk_cliente),
        fk_canal_venda: Number(venda.fk_canal_venda),
        fk_forma_pagamento: Number(venda.fk_forma_pagamento),
        valor_frete: porTransportadora ? freteAtual : num(venda.valor_frete),
        fk_transportadora: porTransportadora ? Number(venda.fk_transportadora) : null,
        fk_localizacao_destino: porTransportadora && venda.fk_destino ? Number(venda.fk_destino) : null,
        data_hora_pedido: venda.data_hora_pedido || null,
        itens: venda.itens.map((i) => ({
          fk_produto: Number(i.fk_produto), quantidade: Math.trunc(num(i.quantidade)), valor_unitario: num(i.valor_unitario),
        })),
      });
      onCriada(r);
    } catch (e) {
      setErro(e);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      eyebrow="NOVA VENDA"
      title="Registrar pedido"
      width={640}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn primary" data-testid="salvar-venda" onClick={salvar} disabled={salvando}>
            <I.check size={13} /> {salvando ? "Registrando..." : "Registrar venda"}
          </button>
        </>
      }
    >
      {erro && <div data-testid="erro-venda"><ErrorCard erro={erro} onClose={() => setErro(null)} /></div>}

      <Field label="Cliente">
        <SearchSelect
          value={venda.fk_cliente}
          onChange={set("fk_cliente")}
          onQueryChange={clientes.rodar}
          options={clientes.opcoes(venda.fk_cliente, (c) => `${c.nome}${c.documento ? " · " + c.documento : ""}`)}
          placeholder="Buscar por nome ou documento"
          emptyLabel="Nenhum cliente encontrado."
        />
      </Field>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="Canal de venda">
          <select data-testid="canal" value={venda.fk_canal_venda} onChange={set("fk_canal_venda")}>
            <option value="">Selecione</option>
            {(canais.data || []).filter((c) => c.ativo !== false).map((c) => <option key={c.id} value={c.id}>{c.canal_venda}</option>)}
          </select>
        </Field>
        <Field label="Forma de pagamento">
          <select data-testid="forma" value={venda.fk_forma_pagamento} onChange={set("fk_forma_pagamento")}>
            <option value="">Selecione</option>
            {(formas.data || []).map((f) => <option key={f.id} value={f.id}>{f.forma_pagamento}</option>)}
          </select>
        </Field>
        <Field label="Data e hora" hint="Em branco = agora. O pedido entra como Pendente.">
          <input data-testid="data" type="datetime-local" value={venda.data_hora_pedido} onChange={set("data_hora_pedido")} />
        </Field>
      </div>

      <div className="itens-op-head">
        <span>Itens</span>
        <button className="btn ghost" data-testid="add-item" style={{ fontSize: 12, padding: "5px 10px" }} onClick={() => setVenda((v) => ({ ...v, itens: [...v.itens, itemVazio()] }))}>
          <I.plus size={12} /> Adicionar item
        </button>
      </div>
      {venda.itens.map((item, n) => {
        const p = produtos.porId(item.fk_produto);
        const q = Math.trunc(num(item.quantidade));
        const semSaldo = p && q > p.saldo_atual;
        return (
          <div className="item-op" key={item.key} data-testid={`item-${n}`}>
            <div className="item-op-produto">
              <SearchSelect
                value={item.fk_produto}
                onChange={(id) => escolherProduto(item.key, id)}
                onQueryChange={produtos.rodar}
                options={produtos.opcoes(item.fk_produto, (x) => x.nome_produto.trim())}
                placeholder="Buscar produto"
                emptyLabel="Nenhum produto encontrado."
              />
              {p && (
                <div className={"hint " + (semSaldo ? "neg" : p.saldo_atual <= p.estoque_min ? "warn" : "")}>
                  Estoque: {p.saldo_atual} un.{p.saldo_atual <= p.estoque_min ? " (abaixo do mínimo)" : ""} · custo {fmt.brl(p.custo_unitario)}
                </div>
              )}
            </div>
            <input className="item-op-qtd" type="number" min="1" step="1" aria-label="Quantidade" value={item.quantidade} onChange={(e) => setItem(item.key, "quantidade", e.target.value)} />
            <input className="item-op-preco" inputMode="decimal" aria-label="Preço unitário" placeholder="Preço" value={item.valor_unitario} onChange={(e) => setItem(item.key, "valor_unitario", e.target.value)} />
            <div className="item-op-sub">{fmt.brl(q * num(item.valor_unitario))}</div>
            <button
              className="icon-btn"
              aria-label="Remover item"
              disabled={venda.itens.length === 1}
              onClick={() => setVenda((v) => ({ ...v, itens: v.itens.filter((i) => i.key !== item.key) }))}
            >
              <I.trash size={13} />
            </button>
          </div>
        );
      })}

      <div className="itens-op-head" style={{ marginTop: 18 }}><span>Entrega</span></div>
      <div className="seg-entrega" role="radiogroup">
        {[["transportadora", "Enviar por transportadora"], ["retirada", "Retirada na loja / frete manual"]].map(([id, rotulo]) => (
          <button key={id} type="button" role="radio" aria-checked={venda.entrega === id} data-testid={`entrega-${id}`}
            className={"btn " + (venda.entrega === id ? "primary" : "ghost")} style={{ fontSize: 12, padding: "6px 10px" }}
            onClick={() => setVenda((v) => ({ ...v, entrega: id }))}>{rotulo}</button>
        ))}
      </div>

      {porTransportadora ? (
        <div className="entrega-box">
          {!venda.fk_cliente ? (
            <div className="hint">Escolha o cliente e os produtos para calcular o frete.</div>
          ) : (
            <>
              <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                <span className="hint" data-testid="destino">
                  {cotacao ? <>De <b>{cotacao.origem}</b> para <b>{cotacao.destino}</b> · {cotacao.zona} · {fmt.int(cotacao.unidades)} volume(s), {cotacao.peso_total_kg.toLocaleString("pt-BR")} kg</> : cotando ? "Calculando…" : ""}
                </span>
                {!trocarDestino && <button type="button" className="btn ghost" style={{ fontSize: 11, padding: "3px 8px" }} onClick={() => setTrocarDestino(true)}>Outro endereço</button>}
              </div>
              {trocarDestino && (
                <Field label="Cidade de entrega" hint="Vazio = cidade do cadastro do cliente.">
                  <SearchSelect
                    value={venda.fk_destino}
                    onChange={(id) => setVenda((v) => ({ ...v, fk_destino: id }))}
                    onQueryChange={cidades.rodar}
                    options={cidades.opcoes(venda.fk_destino, (c) => `${c.cidade}/${c.estado}`)}
                    placeholder="Buscar cidade"
                    emptyLabel="Nenhuma cidade encontrada."
                  />
                </Field>
              )}
              {cotErro && <ErrorCard erro={cotErro} compact />}
              {cotacao && (
                <div className="cotacao-lista" role="radiogroup" data-testid="cotacao">
                  {cotacao.opcoes.length === 0 && <div className="hint">Nenhuma transportadora ativa. Cadastre em Administrativo → Transportadoras.</div>}
                  {cotacao.opcoes.map((o) => (
                    <label key={o.fk_transportadora} className={"cotacao-op" + (String(o.fk_transportadora) === String(venda.fk_transportadora) ? " ativa" : "")}>
                      <input type="radio" name="transportadora" checked={String(o.fk_transportadora) === String(venda.fk_transportadora)}
                        onChange={() => setVenda((v) => ({ ...v, fk_transportadora: String(o.fk_transportadora) }))} />
                      <span className="cotacao-nome">{o.transportadora}</span>
                      <span className="hint">{o.prazo_dias} dia(s)</span>
                      <b>{fmt.brl(o.valor_frete)}</b>
                    </label>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-2" style={{ gap: 12, marginTop: 10 }}>
          <Field label="Frete (R$)" hint="Retirada na loja: deixe 0.">
            <input data-testid="frete" inputMode="decimal" placeholder="0,00" value={venda.valor_frete} onChange={set("valor_frete")} />
          </Field>
          <div />
        </div>
      )}
      <ResumoValores itens={contas.itens} frete={contas.frete} total={contas.total} custo={contas.custo} />
    </Drawer>
  );
}
