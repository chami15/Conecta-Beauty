import { useState, useEffect, useMemo } from "react";
import { I } from "../components/icons";
import {
  Card, ManageDropdown, CrudToolbar, DataTable, Drawer, Field, ErrorCard, SearchSelect,
  useApi, LoadingState, ErrorState, Pagination, fmt,
 lerNumero,
} from "../components/ui";
import { api } from "../api";
import "../css/Financeiro.css";
import FinanceiroContas from "./FinanceiroContas";

export default function Financeiro({ dateFrom, dateTo }) {
  const [route, setRoute] = useState("contas");
  const [selected, setSelected] = useState(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState("create");
  const [drawerRow, setDrawerRow] = useState(null);
    const [page, setPage] = useState(1);
  const [formData, setFormData] = useState({});
  const [crudReload, setCrudReload] = useState(0);
  const [saveError, setSaveError] = useState(null);
  const [crudError, setCrudError] = useState(null);

  const toggle = (id) => { const n = new Set(selected); n.has(id) ? n.delete(id) : n.add(id); setSelected(n); };
  useEffect(() => { setSelected(new Set()); setPage(1); setCrudError(null); }, [route]);

  const openCreate = () => {
    setDrawerMode("create");
    setDrawerRow(null);
    setFormData({});
    setSaveError(null);
    setCrudError(null);
    setDrawerOpen(true);
  };

  const openEdit = (row) => {
    setDrawerMode("edit");
    setDrawerRow(row);
    setFormData(row ?? {});
    setSaveError(null);
    setCrudError(null);
    setDrawerOpen(true);
  };

  const handleEditToolbar = async () => {
    if (selected.size !== 1) return;
    const [id] = [...selected];
    try {
      const row = route === "formas"
        ? await api.financeiro.formasPagamento.get(id)
        : await api.financeiro.transacoes.get(id);
      openEdit(row);
    } catch (e) {
      e.message = `Não foi possível abrir o registro para edição. ${e.message || ""}`.trim();
      setCrudError(e);
    }
  };

  const handleSave = async () => {
    setSaveError(null);
    try {
      let body = { ...formData };
      if (route === "transacoes") {
        body.numero_transacao = parseInt(body.numero_transacao) || 0;
        body.valor_total_transacao = lerNumero(body.valor_total_transacao, "Valor", 0);
        body.fk_forma_pagamento = body.fk_forma_pagamento ? parseInt(body.fk_forma_pagamento) : null;
        if (!body.tipo_transacao) body.tipo_transacao = "Credito";
        if (!body.status_transacao) body.status_transacao = "Prevista";
      }

      if (drawerMode === "create") {
        if (route === "formas") await api.financeiro.formasPagamento.create(body);
        else await api.financeiro.transacoes.create(body);
      } else {
        const id = drawerRow?.id;
        if (route === "formas") await api.financeiro.formasPagamento.update(id, body);
        else await api.financeiro.transacoes.update(id, body);
      }
      setDrawerOpen(false);
      setCrudError(null);
      setSelected(new Set());
      setPage(1);
      setCrudReload((r) => r + 1);
    } catch (e) {
      setSaveError(e);
    }
  };

  const handleDelete = async () => {
    const qtd = selected.size;
    if (!qtd || !window.confirm(`Excluir ${qtd} registro(s)? Esta ação não pode ser desfeita.`)) return;
    const failed = [];
    let ultimoErro = null;
    for (const id of selected) {
      try {
        if (route === "formas") await api.financeiro.formasPagamento.delete(id);
        else await api.financeiro.transacoes.delete(id);
      } catch (e) {
        failed.push(id);
        ultimoErro = e;
      }
    }
    setSelected(new Set());
    if (failed.length) {
      ultimoErro.message = `${failed.length} de ${qtd} registro(s) não foram excluídos. ${ultimoErro.message || ""}`.trim();
      setCrudError(ultimoErro);
    } else {
      setCrudError(null);
    }
    setPage(1);
    setCrudReload((r) => r + 1);
  };

  const sideItems = [
    { id: "contas", label: "Contas a receber e pagar", icon: <I.calendar size={15} /> },
    { section: "Gerenciar" },
    { id: "transacoes", label: "Transações", icon: <I.receipt size={15} /> },
    { id: "formas", label: "Formas de pagto.", icon: <I.coins size={15} /> },
  ];

  const titleMap = {
    contas: "Contas a receber e a pagar", transacoes: "Transações",
    formas: "Formas de pagamento",
  };

  const drawerTitle = {
    transacoes: drawerMode === "edit" ? "Editar transação" : "Nova transação",
    formas: drawerMode === "edit" ? "Editar forma" : "Nova forma de pagamento",
  }[route] || "Novo registro";

  return (
    <>
      <div className="screen-pad screen-anim">
        <div className="screen-header">
          <div>
            <div className="screen-eyebrow">03 · Financeiro</div>
            <div className="screen-title">{titleMap[route]}</div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {route !== "contas" && (
              <button className="btn ghost" onClick={() => setRoute("contas")}>
                <I.arrowLeft size={13} /> Voltar às contas
              </button>
            )}
            <ManageDropdown items={sideItems} value={route} onChange={setRoute} />
          </div>
        </div>

        {route === "contas"
          ? <FinanceiroContas />
          : <FinanceiroCrud entity={route} page={page} onPage={setPage}
              selected={selected} toggle={toggle} setSelected={setSelected}
              reload={crudReload}
              actionError={crudError}
              onAdd={openCreate}
              onEdit={handleEditToolbar}
              onRowEdit={openEdit}
              onDelete={handleDelete}
            />
        }
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} eyebrow={drawerMode === "edit" ? "EDITAR" : "NOVO REGISTRO"} title={drawerTitle}
        footer={
          <>
            <button className="btn ghost" onClick={() => setDrawerOpen(false)}>Cancelar</button>
            <button className="btn primary" onClick={handleSave}><I.check size={13} /> Salvar</button>
          </>
        }
      >
        {saveError && <ErrorCard erro={saveError} onClose={() => setSaveError(null)} />}
        <FinanceiroForm entity={route} data={formData} onChange={setFormData} />
      </Drawer>
    </>
  );
}

function FinanceiroCrud({ entity, page, onPage, selected, toggle, setSelected, onAdd, onEdit, onRowEdit, onDelete, reload, actionError }) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({});
  const [dateFilter, setDateFilter] = useState({ from: "", to: "" });

  useEffect(() => {
    setSearch("");
    setFilters({});
  }, [entity]);

  const queryPage = search ? 1 : page;
  const querySize = search ? 100 : 20;

  const fetcher = useMemo(() => {
    if (entity === "transacoes") return () => api.financeiro.transacoes.list(queryPage, querySize);
    return () => api.financeiro.formasPagamento.list();
  }, [entity, queryPage, querySize]);

  const { data, loading, error } = useApi(fetcher, [entity, queryPage, querySize, reload]);

  const rawRows = Array.isArray(data) ? data : (data?.items ?? data?.data ?? []);

  const rows = useMemo(() => {
    const q = search.toLowerCase();
    return rawRows.filter((r) => {
      const str = JSON.stringify(r).toLowerCase();
      if (q && !str.includes(q)) return false;
      if (filters.status && r.status_transacao !== filters.status) return false;
      if (entity === "transacoes" && filters.tipo && r.tipo_transacao !== filters.tipo) return false;
      if (filters.year) {
        const sourceDate = r.data_pagamento ?? r.data_hora_lancamento;
        if (!sourceDate || String(new Date(sourceDate).getFullYear()) !== String(filters.year)) return false;
      }
      if (filters.month) {
        const sourceDate = r.data_pagamento ?? r.data_hora_lancamento;
        if (!sourceDate || String(new Date(sourceDate).getMonth() + 1).padStart(2, "0") !== String(filters.month).padStart(2, "0")) return false;
      }
      if (dateFilter.from || dateFilter.to) {
        const sourceDate = r.data_pagamento ?? r.data_hora_lancamento;
        const dateStr = sourceDate ? String(sourceDate).slice(0, 10) : null;
        if (!dateStr) return false;
        if (dateFilter.from && dateStr < dateFilter.from) return false;
        if (dateFilter.to && dateStr > dateFilter.to) return false;
      }
      return true;
    }).sort((a, b) => Number(b.id ?? 0) - Number(a.id ?? 0));
  }, [rawRows, search, filters, entity, dateFilter]);

  const total = search ? rows.length : (data?.total ?? rawRows.length);
  const hasActiveFilters = Object.values(filters).some(Boolean);

  const cols = useMemo(() => {
    if (entity === "transacoes") return [
      { key: "numero_transacao", label: "Nº", width: 80, render: (r) => <span className="mono" style={{ color: "var(--fg-3)" }}>#{r.numero_transacao ?? r.id}</span> },
      { key: "historico", label: "Histórico", render: (r) => (
        <div>
          <div style={{ color: "var(--fg)" }}>{r.historico ?? r.descricao ?? "—"}</div>
          <div style={{ fontSize: 11, color: "var(--fg-4)", marginTop: 2 }}>{r.categoria ?? ""}</div>
        </div>
      )},
      { key: "tipo_transacao", label: "Tipo", width: 110, render: (r) => (
        <span className={"chip " + (r.tipo_transacao === "Credito" || r.tipo_transacao === "Crédito" ? "pos" : "neg")}>
          {r.tipo_transacao === "Credito" || r.tipo_transacao === "Crédito" ? <I.arrowUp size={10} stroke={2.5} /> : <I.arrowDown size={10} stroke={2.5} />}
          {r.tipo_transacao}
        </span>
      )},
      { key: "valor_total_transacao", label: "Valor", num: true, width: 140, render: (r) => (
        <span className="mono" style={{ color: (r.tipo_transacao === "Credito" || r.tipo_transacao === "Crédito") ? "var(--pos)" : "var(--fg)" }}>
          {(r.tipo_transacao === "Credito" || r.tipo_transacao === "Crédito") ? "+" : "−"} {fmt.brl(r.valor_total_transacao ?? r.valor ?? 0)}
        </span>
      )},
      { key: "data_pagamento", label: "Periodo", width: 120, render: (r) => <span className="mono" style={{ color: "var(--fg-3)" }}>{fmt.monthYear(r.data_pagamento)}</span> },
      { key: "status_transacao", label: "Status", width: 120, render: (r) => (
        <span className={"chip " + (r.status_transacao === "Paga" ? "pos" : r.status_transacao === "Prevista" ? "warn" : r.status_transacao === "Cancelada" ? "neg" : "")}>{r.status_transacao ?? "—"}</span>
      )},
    ];
    return [
      { key: "forma_pagamento", label: "Forma de pagamento", render: (r) => (
        <div className="row" style={{ gap: 10 }}>
          <span style={{ width: 30, height: 30, borderRadius: 6, background: "var(--bg-1)", border: "1px solid var(--line)", display: "grid", placeItems: "center" }}>
            <I.receipt size={13} style={{ color: "var(--fg-3)" }} />
          </span>
          <span style={{ color: "var(--fg)" }}>{r.forma_pagamento ?? r.nome ?? "—"}</span>
        </div>
      )},
    ];
  }, [entity]);

  const filterContent = useMemo(() => {
    if (entity === "formas") return null;

    const statusOptions = [...new Set(rawRows.map((row) => row.status_transacao).filter(Boolean))];
    const tipoOptions = [...new Set(rawRows.map((row) => row.tipo_transacao).filter(Boolean))];
    const yearOptions = [...new Set(rawRows.map((row) => {
      const sourceDate = row.data_pagamento ?? row.data_hora_lancamento;
      return sourceDate ? String(new Date(sourceDate).getFullYear()) : null;
    }).filter(Boolean))].sort().reverse();

    return (
      <>
        <Field label="Status">
          <select value={filters.status ?? ""} onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}>
            <option value="">Todos</option>
            {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </Field>
        {entity === "transacoes" && (
          <Field label="Tipo">
            <select value={filters.tipo ?? ""} onChange={(e) => setFilters((prev) => ({ ...prev, tipo: e.target.value }))}>
              <option value="">Todos</option>
              {tipoOptions.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}
            </select>
          </Field>
        )}
        <Field label="Ano">
          <select value={filters.year ?? ""} onChange={(e) => setFilters((prev) => ({ ...prev, year: e.target.value, month: e.target.value ? prev.month : "" }))}>
            <option value="">Todos</option>
            {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </Field>
        <Field label="Mes">
          <select value={filters.month ?? ""} onChange={(e) => setFilters((prev) => ({ ...prev, month: e.target.value }))}>
            <option value="">Todos</option>
            {Array.from({ length: 12 }).map((_, index) => {
              const value = String(index + 1).padStart(2, "0");
              return <option key={value} value={value}>{value}</option>;
            })}
          </select>
        </Field>
      </>
    );
  }, [entity, filters, rawRows]);

  return (
    <Card flush>
      <div style={{ padding: 16 }}>
        <CrudToolbar
          searchPlaceholder={`Buscar em ${entity}...`}
          onSearch={setSearch}
          selectedCount={selected.size}
          onAdd={onAdd}
          onEdit={onEdit}
          onDelete={onDelete}
          filterContent={filterContent}
          filterActive={hasActiveFilters}
          onClearFilters={() => setFilters({})}
          extraFilters={entity === "transacoes" && (
            <>
              <input type="date" value={dateFilter.from} onChange={(e) => setDateFilter((f) => ({ ...f, from: e.target.value }))}
                style={{ padding: "7px 10px", border: "1px solid var(--line)", borderRadius: "var(--r)", fontSize: 12, color: "var(--fg)" }} />
              <span style={{ color: "var(--fg-4)", fontSize: 12 }}>→</span>
              <input type="date" value={dateFilter.to} onChange={(e) => setDateFilter((f) => ({ ...f, to: e.target.value }))}
                style={{ padding: "7px 10px", border: "1px solid var(--line)", borderRadius: "var(--r)", fontSize: 12, color: "var(--fg)" }} />
            </>
          )}
        />
        {actionError && <ErrorCard erro={actionError} />}
        {loading ? <LoadingState /> : error ? <ErrorState msg={error} /> : (
          <>
            <DataTable columns={cols} rows={rows} selected={selected} onToggle={toggle}
              onRowEdit={onRowEdit}
              onToggleAll={() => {
                if (selected.size === rows.length) setSelected(new Set());
                else setSelected(new Set(rows.map((r) => r.id)));
              }}
            />
            {!search && <Pagination page={page} total={total} pageSize={20} onPage={onPage} />}
          </>
        )}
      </div>
    </Card>
  );
}

/* ─── Forms ─── */
function FinanceiroForm({ entity, data = {}, onChange }) {
  const set = (field) => (e) => onChange((prev) => ({ ...prev, [field]: e.target.value }));
  const formas = useApi(() => api.financeiro.formasPagamento.list(), []);
  const formaOptions = (formas.data ?? []).map((item) => ({
    value: item.id ?? item.id_forma_pagamento,
    label: item.forma_pagamento ?? item.nome ?? `Forma ${item.id}`,
  }));

  if (entity === "transacoes") return (
    <>
      <Field label="Número da transação"><input type="number" value={data.numero_transacao ?? ""} onChange={set("numero_transacao")} /></Field>
      <Field label="Tipo">
        <select value={data.tipo_transacao ?? "Credito"} onChange={set("tipo_transacao")}>
          <option value="Credito">Crédito (receita)</option>
          <option value="Debito">Débito (despesa)</option>
        </select>
      </Field>
      <Field label="Histórico">
        <input value={data.historico ?? ""} onChange={set("historico")} placeholder="Ex.: Recebimento pedido #1284" />
      </Field>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="Valor total">
          <input value={data.valor_total_transacao ?? ""} onChange={set("valor_total_transacao")} placeholder="R$ 0,00" />
        </Field>
        <Field label="Forma de pagamento">
          <select value={data.fk_forma_pagamento ?? ""} onChange={set("fk_forma_pagamento")}>
            <option value="">Selecione</option>
            <option value="1">PIX</option>
            <option value="2">Crédito</option>
            <option value="3">Boleto</option>
            <option value="4">Débito</option>
            <option value="5">Dinheiro</option>
            <option value="6">Transferência</option>
          </select>
        </Field>
      </div>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="Data pagamento">
          <input type="date" value={data.data_pagamento ?? ""} onChange={set("data_pagamento")} />
        </Field>
        <Field label="Status">
          <select value={data.status_transacao ?? "Prevista"} onChange={set("status_transacao")}>
            <option value="Prevista">Prevista</option>
            <option value="Confirmada">Confirmada</option>
            <option value="Paga">Paga</option>
            <option value="Cancelada">Cancelada</option>
          </select>
        </Field>
      </div>
    </>
  );
  return (
    <>
      <Field label="Forma de pagamento">
        <select value={data.forma_pagamento ?? ""} onChange={set("forma_pagamento")}>
          <option value="">Selecione</option>
          <option value="PIX">PIX</option>
          <option value="Crédito">Crédito</option>
          <option value="Boleto">Boleto</option>
          <option value="Débito">Débito</option>
          <option value="Dinheiro">Dinheiro</option>
          <option value="Transferência">Transferência</option>
        </select>
      </Field>
    </>
  );
}
