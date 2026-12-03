import { useState } from "react";
import { I } from "./icons";
import { Drawer, Field, ErrorCard, SearchSelect, useApi, useBuscaRemota, fmt, parseNum } from "./ui";
import { api } from "../api";

// Compra de mercadoria: um formulário só para o financeiro e o estoque.
// Ao registrar, o sistema cria a conta a pagar (categoria "Compra de mercadorias") e dá entrada
// de cada produto no estoque. Usado em Financeiro > A pagar e em Estoque (atalho "Comprar").

const hojeISO = () => new Date().toISOString().slice(0, 10);
const emDias = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const novoItem = (p) => ({
  key: Math.random().toString(36).slice(2),
  fk_produto: p?.id_produto ? String(p.id_produto) : "",
  quantidade: p?.sugestao_compra ? String(p.sugestao_compra) : "1",
  valor_unitario: p?.custo_unitario ? p.custo_unitario.toFixed(2).replace(".", ",") : "",
});

export default function CompraDrawer({ produtoInicial, onClose, onFeito }) {
  const [c, setC] = useState({
    fk_fornecedor: produtoInicial?.id_fornecedor ? String(produtoInicial.id_fornecedor) : "",
    data_recebimento: hojeISO(),
    vencimento: emDias(30),
    fk_forma_pagamento: "",
    itens: [novoItem(produtoInicial)],
  });
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const formas = useApi(() => api.financeiro.formasPagamento.list(), []);
  const fornecedores = useBuscaRemota((t) => api.admin.fornecedores.list(1, 30, { search: t, ativo: "ativos" }).then((r) => r.data));
  const produtos = useBuscaRemota((t) => api.vendas.produtos(t).then((l) => l.map((p) => ({ ...p, id: p.id_produto }))));
  // O fornecedor do produto vindo do Estoque pode não estar entre os primeiros da busca: entra na lista.
  const opcoesFornecedor = () => {
    const lista = fornecedores.opcoes(c.fk_fornecedor, (f) => f.nome_fornecedor);
    if (produtoInicial?.id_fornecedor && String(c.fk_fornecedor) === String(produtoInicial.id_fornecedor)
        && !lista.some((o) => String(o.value) === String(c.fk_fornecedor))) {
      return [{ value: String(produtoInicial.id_fornecedor), label: produtoInicial.nome_fornecedor }, ...lista];
    }
    return lista;
  };

  const setItem = (key, campo, valor) => setC((x) => ({ ...x, itens: x.itens.map((i) => (i.key === key ? { ...i, [campo]: valor } : i)) }));
  const escolher = (key, id) => {
    const p = produtos.porId(id);
    setC((x) => ({
      ...x,
      itens: x.itens.map((i) => (i.key === key
        ? { ...i, fk_produto: id, valor_unitario: p ? p.custo_unitario.toFixed(2).replace(".", ",") : i.valor_unitario }
        : i)),
    }));
  };
  const total = c.itens.reduce((t, i) => t + (Math.trunc(Number(i.quantidade)) || 0) * (parseNum(i.valor_unitario) || 0), 0);

  const salvar = async () => {
    const vistos = new Set();
    for (const [n, i] of c.itens.entries()) {
      const r = `Item ${n + 1}`;
      if (!i.fk_produto) return setErro(`${r}: escolha o produto.`);
      if (vistos.has(String(i.fk_produto))) return setErro(`${r}: produto repetido, junte as quantidades num item só.`);
      vistos.add(String(i.fk_produto));
      const q = Number(i.quantidade);
      if (!Number.isInteger(q) || q <= 0) return setErro(`${r}: a quantidade precisa ser um número inteiro maior que zero.`);
      const v = parseNum(i.valor_unitario);
      if (Number.isNaN(v) || v < 0) return setErro(`${r}: informe o custo unitário (ex.: 129,90).`);
    }
    if (!(total > 0)) return setErro("O valor total da compra precisa ser maior que zero.");
    if (!c.data_recebimento || c.data_recebimento > hojeISO()) return setErro("Informe a data em que a mercadoria chegou (não pode ser no futuro).");
    if (!c.vencimento) return setErro("Informe o vencimento do pagamento ao fornecedor.");
    setErro(null);
    setSalvando(true);
    try {
      const r = await api.financeiro.compras.create({
        fk_fornecedor: c.fk_fornecedor ? Number(c.fk_fornecedor) : null,
        vencimento: c.vencimento,
        data_recebimento: c.data_recebimento,
        fk_forma_pagamento: c.fk_forma_pagamento ? Number(c.fk_forma_pagamento) : null,
        itens: c.itens.map((i) => ({ fk_produto: Number(i.fk_produto), quantidade: Number(i.quantidade), valor_unitario: parseNum(i.valor_unitario) })),
      });
      onFeito?.(r);
    } catch (e) { setErro(e); } finally { setSalvando(false); }
  };

  return (
    <Drawer open onClose={onClose} eyebrow="COMPRA DE MERCADORIA" title="Registrar compra" width={640}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn primary" data-testid="salvar-compra" onClick={salvar} disabled={salvando}>
          <I.check size={13} /> {salvando ? "Registrando..." : "Registrar compra"}
        </button>
      </>}>
      {erro && <div data-testid="erro-compra"><ErrorCard erro={erro} onClose={() => setErro(null)} /></div>}
      <div className="hint" style={{ marginBottom: 14 }}>
        Ao registrar, os produtos entram no estoque e a conta fica em <b>Financeiro → A pagar</b>.
      </div>

      <Field label="Fornecedor" hint="Opcional.">
        <SearchSelect
          value={c.fk_fornecedor}
          onChange={(id) => setC((x) => ({ ...x, fk_fornecedor: id }))}
          onQueryChange={fornecedores.rodar}
          options={opcoesFornecedor()}
          placeholder="Buscar fornecedor"
          emptyLabel="Nenhum fornecedor encontrado."
        />
      </Field>

      <div className="itens-op-head">
        <span>Produtos</span>
        <button className="btn ghost" data-testid="compra-add-item" style={{ fontSize: 12, padding: "5px 10px" }}
          onClick={() => setC((x) => ({ ...x, itens: [...x.itens, novoItem()] }))}>
          <I.plus size={12} /> Adicionar produto
        </button>
      </div>
      {c.itens.map((item, n) => {
        const p = produtos.porId(item.fk_produto);
        const nomeInicial = !p && produtoInicial && String(produtoInicial.id_produto) === String(item.fk_produto) ? produtoInicial.nome_produto : null;
        return (
          <div className="item-op" key={item.key} data-testid={`compra-item-${n}`}>
            <div className="item-op-produto">
              <SearchSelect
                value={item.fk_produto}
                onChange={(id) => escolher(item.key, id)}
                onQueryChange={produtos.rodar}
                options={nomeInicial
                  ? [{ value: item.fk_produto, label: nomeInicial }, ...produtos.opcoes("", (x) => x.nome_produto.trim())]
                  : produtos.opcoes(item.fk_produto, (x) => x.nome_produto.trim())}
                placeholder="Buscar produto"
                emptyLabel="Nenhum produto encontrado."
              />
              {(p || produtoInicial) && (p ? <div className="hint">Estoque atual: {p.saldo_atual} un.</div>
                : nomeInicial ? <div className="hint">Estoque atual: {produtoInicial.saldo_atual} un.</div> : null)}
            </div>
            <input className="item-op-qtd" type="number" min="1" step="1" aria-label="Quantidade" value={item.quantidade}
              onChange={(e) => setItem(item.key, "quantidade", e.target.value)} />
            <input className="item-op-preco" inputMode="decimal" aria-label="Custo unitário" placeholder="Custo" value={item.valor_unitario}
              onChange={(e) => setItem(item.key, "valor_unitario", e.target.value)} />
            <div className="item-op-sub">{fmt.brl((Math.trunc(Number(item.quantidade)) || 0) * (parseNum(item.valor_unitario) || 0))}</div>
            <button className="icon-btn" aria-label="Remover produto" disabled={c.itens.length === 1}
              onClick={() => setC((x) => ({ ...x, itens: x.itens.filter((i) => i.key !== item.key) }))}>
              <I.trash size={13} />
            </button>
          </div>
        );
      })}

      <div className="grid grid-3" style={{ gap: 12, marginTop: 14 }}>
        <Field label="Chegou em"><input type="date" data-testid="compra-chegada" value={c.data_recebimento} max={hojeISO()}
          onChange={(e) => setC((x) => ({ ...x, data_recebimento: e.target.value }))} /></Field>
        <Field label="Vencimento"><input type="date" data-testid="compra-vencimento" value={c.vencimento}
          onChange={(e) => setC((x) => ({ ...x, vencimento: e.target.value }))} /></Field>
        <Field label="Pagamento">
          <select value={c.fk_forma_pagamento} onChange={(e) => setC((x) => ({ ...x, fk_forma_pagamento: e.target.value }))}>
            <option value="">A definir</option>
            {(formas.data || []).filter((f) => f.ativo !== false).map((f) => <option key={f.id} value={f.id}>{f.forma_pagamento}</option>)}
          </select>
        </Field>
      </div>
      <div className="resumo-op">
        <div className="total"><span>Total da compra</span><b data-testid="compra-total">{fmt.brl(total)}</b></div>
      </div>
    </Drawer>
  );
}
