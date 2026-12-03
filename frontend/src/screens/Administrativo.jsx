import { useState, useEffect, useMemo } from "react";
import { I } from "../components/icons";
import {
  Card, SegmentedNav, CrudToolbar, DataTable, Drawer, Field, ErrorCard, SearchSelect,
  useApi, LoadingState, ErrorState, Pagination, fmt,
 lerNumero,
} from "../components/ui";
import { api } from "../api";
import "../css/Administrativo.css";

export default function Administrativo() {
  const [route, setRoute] = useState("clientes");
  const [selected, setSelected] = useState(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState("create");
  const [drawerRow, setDrawerRow] = useState(null);
  const [formData, setFormData] = useState({});
  const [page, setPage] = useState(1);
  const [crudReload, setCrudReload] = useState(0);
  const [saveError, setSaveError] = useState(null);
  const [crudError, setCrudError] = useState(null);

  const toggle = (id) => { const n = new Set(selected); n.has(id) ? n.delete(id) : n.add(id); setSelected(n); };
  useEffect(() => { setSelected(new Set()); setPage(1); setCrudError(null); }, [route]);

  const openCreate = () => {
    setFormData({});
    setSaveError(null);
    setCrudError(null);
    setDrawerMode("create");
    setDrawerRow(null);
    setDrawerOpen(true);
  };

  const openEdit = (row) => {
    setFormData(row ?? {});
    setSaveError(null);
    setCrudError(null);
    setDrawerMode("edit");
    setDrawerRow(row);
    setDrawerOpen(true);
  };

  const handleEditToolbar = async () => {
    if (selected.size !== 1) return;
    const [id] = [...selected];
    try {
      const row = route === "canais"
        ? await api.admin.canais.get(id)
        : await api.admin[route]?.get(id);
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

      if (route === "clientes") {
        if (body.fk_localizacao) body.fk_localizacao = parseInt(body.fk_localizacao) || null;
        body.ativo = body.ativo !== "false" && body.ativo !== false;
      } else if (route === "produtos") {
        body.custo_unitario = lerNumero(body.custo_unitario, "Custo unitário", 0);
        body.peso_kg = lerNumero(body.peso_kg, "Peso (kg)", null);
        body.estoque_min = parseInt(body.estoque_min) || 0;
        body.estoque_max = body.estoque_max ? parseInt(body.estoque_max) : null;
        body.ativo = body.ativo !== "false" && body.ativo !== false;
        if (body.id_categoria) body.id_categoria = parseInt(body.id_categoria) || null;
        if (body.id_fornecedor) body.id_fornecedor = parseInt(body.id_fornecedor) || null;
      } else if (route === "fornecedores") {
        if (body.id_localizacao) body.id_localizacao = parseInt(body.id_localizacao) || null;
        body.ativo = body.ativo !== "false" && body.ativo !== false;
      } else if (route === "transportadoras") {
        body = {
          nome_transportadora: (body.nome_transportadora ?? "").trim(),
          cnpj: body.cnpj || null,
          telefone: body.telefone || null,
          media_entrega: lerNumero(body.media_entrega, "Prazo médio (dias)", 7),
          frete_kg_base: lerNumero(body.frete_kg_base, "Preço por kg", null),
          adicional_volume: lerNumero(body.adicional_volume, "Adicional por volume", null),
          ativo: body.ativo !== "false" && body.ativo !== false,
        };
      } else if (route === "formas") {
        body = { forma_pagamento: (body.forma_pagamento ?? "").trim(), ativo: body.ativo !== "false" && body.ativo !== false };
      } else if (route === "canais") {
        body.ativo = body.ativo !== "false" && body.ativo !== false;
        if (!body.tipo_canal) body.tipo_canal = "Online";
      }

      if (drawerMode === "create") {
        await api.admin[route].create(body);
      } else {
        await api.admin[route].update(drawerRow?.id, body);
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
        await api.admin[route]?.delete(id);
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
    { id: "clientes", label: "Clientes", icon: <I.users size={15} /> },
    { id: "produtos", label: "Produtos", icon: <I.box size={15} /> },
    { id: "fornecedores", label: "Fornecedores", icon: <I.truck size={15} /> },
    { id: "canais", label: "Canais de venda", icon: <I.store size={15} /> },
    { id: "formas", label: "Formas de pagamento", icon: <I.coins size={15} /> },
    { id: "transportadoras", label: "Transportadoras", icon: <I.truck size={15} /> },
  ];

  const titleMap = { clientes: "Clientes", produtos: "Produtos", fornecedores: "Fornecedores", canais: "Canais de venda", formas: "Formas de pagamento", transportadoras: "Transportadoras" };

  const drawerTitle = {
    clientes: drawerMode === "edit" ? "Editar cliente" : "Novo cliente",
    produtos: drawerMode === "edit" ? "Editar produto" : "Novo produto",
    fornecedores: drawerMode === "edit" ? "Editar fornecedor" : "Novo fornecedor",
    canais: drawerMode === "edit" ? "Editar canal" : "Novo canal",
    formas: drawerMode === "edit" ? "Editar forma de pagamento" : "Nova forma de pagamento",
    transportadoras: drawerMode === "edit" ? "Editar transportadora" : "Nova transportadora",
  }[route] || "Registro";

  return (
    <>
      <div className="screen-pad screen-anim">
        <div className="screen-header">
          <div>
            <div className="screen-eyebrow">03 · Administrativo</div>
            <div className="screen-title">{titleMap[route]}</div>
          </div>
          <SegmentedNav items={sideItems} value={route} onChange={setRoute} />
        </div>
        <AdminCrud
          entity={route}
          page={page}
          onPage={setPage}
          reload={crudReload}
          actionError={crudError}
          selected={selected}
          toggle={toggle}
          setSelected={setSelected}
          onAdd={openCreate}
          onEdit={handleEditToolbar}
          onRowEdit={openEdit}
          onDelete={handleDelete}
        />
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        eyebrow={drawerMode === "edit" ? "EDITAR REGISTRO" : "NOVO REGISTRO"}
        title={drawerTitle}
        footer={
          <>
            <button className="btn ghost" onClick={() => setDrawerOpen(false)}>Cancelar</button>
            <button className="btn primary" onClick={handleSave}><I.check size={13} /> Salvar</button>
          </>
        }
      >
        {saveError && <ErrorCard erro={saveError} onClose={() => setSaveError(null)} />}
        <AdminForm entity={route} data={formData} onChange={setFormData} />
      </Drawer>
    </>
  );
}

/* ─── CRUD Views ─── */
function AdminCrud({ entity, page, onPage, reload, selected, toggle, setSelected, onAdd, onEdit, onRowEdit, onDelete, actionError }) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({});

  useEffect(() => {
    setSearch("");
    setFilters({});
  }, [entity]);

  // Busca e filtros vão para o banco (antes filtravam só os 20 registros da página).
  const [busca, setBusca] = useState("");
  useEffect(() => { const t = setTimeout(() => setBusca(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => { onPage(1); }, [busca, filters.estado, filters.ativo]);
  const listaPequena = ["canais", "formas", "transportadoras"].includes(entity);  // poucas linhas: filtra na tela

  const { data, loading, error, reload: recarregar } = useApi(
    () => listaPequena
      ? api.admin[entity].list()
      : api.admin[entity].list(page, 20, { search: busca, estado: filters.estado, ativo: filters.ativo }),
    [entity, page, busca, filters.estado, filters.ativo, reload]
  );
  const estados = useApi(() => api.admin.estados(), []);

  const rawRows = Array.isArray(data) ? data : (data?.items ?? data?.data ?? []);

  const rows = useMemo(() => {
    if (!listaPequena) return rawRows;
    const q = busca.toLowerCase();
    return rawRows.filter((r) => {
      if (q && !JSON.stringify(r).toLowerCase().includes(q)) return false;
      if ((entity === "canais" || entity === "transportadoras" || entity === "formas") && filters.ativo) {
        if (filters.ativo === "ativos" && !r.ativo) return false;
        if (filters.ativo === "inativos" && r.ativo) return false;
      }
      return true;
    }).sort((a, b) => Number(b.id ?? 0) - Number(a.id ?? 0));
  }, [rawRows, busca, entity, filters, listaPequena]);

  const total = listaPequena ? rows.length : (data?.total ?? rawRows.length);
  const hasActiveFilters = Object.values(filters).some(Boolean);

  const cols = useMemo(() => {
    if (entity === "clientes") return [
      { key: "nome", label: "Cliente", render: (r) => (
        <div>
          <div style={{ color: "var(--fg)" }}>{r.nome ?? r.nome_cliente ?? "—"}</div>
          <div className="mono" style={{ fontSize: 11, color: "var(--fg-4)", marginTop: 2 }}>{r.documento ?? ""}</div>
        </div>
      )},
      { key: "localizacao", label: "Localização", render: (r) => <span style={{ color: "var(--fg-2)" }}>{r.cidade ?? ""}{r.estado ? " · " + r.estado : ""}</span> },
      { key: "telefone", label: "Telefone", render: (r) => <span className="mono" style={{ color: "var(--fg-3)", fontSize: 12 }}>{r.telefone ?? "—"}</span> },
      { key: "ativo", label: "Status", width: 100, render: (r) => (
        <span className={"chip " + (r.ativo !== false ? "pos" : "neg")}>{r.ativo !== false ? "Ativo" : "Inativo"}</span>
      )},
    ];
    if (entity === "produtos") return [
      { key: "nome", label: "Produto", render: (r) => (
        <div className="row" style={{ gap: 10 }}>
          <span style={{ width: 30, height: 30, borderRadius: 6, background: "var(--bg-1)", border: "1px solid var(--line)", display: "grid", placeItems: "center" }}>
            <I.box size={13} style={{ color: "var(--fg-3)" }} />
          </span>
          <div>
            <div style={{ color: "var(--fg)" }}>{r.nome_produto ?? r.nome ?? "—"}</div>
            <div className="mono" style={{ fontSize: 11, color: "var(--fg-4)", marginTop: 2 }}>{r.sku ?? ""}</div>
          </div>
        </div>
      )},
      { key: "custo_unitario", label: "Custo", num: true, width: 120, render: (r) => fmt.brl(r.custo_unitario ?? 0) },
      { key: "saldo_atual", label: "Estoque", num: true, width: 110, render: (r) => (
        <span className="mono" style={{ color: r.saldo_atual != null && r.saldo_atual <= (r.estoque_min ?? 0) ? "var(--neg)" : "var(--fg)" }}>
          {r.saldo_atual ?? "—"} un.
        </span>
      )},
      { key: "ativo", label: "Status", width: 100, render: (r) => (
        <span className={"chip " + (r.ativo ? "pos" : "neg")}>{r.ativo ? "Ativo" : "Inativo"}</span>
      )},
    ];
    if (entity === "fornecedores") return [
      { key: "nome", label: "Fornecedor", render: (r) => (
        <div>
          <div style={{ color: "var(--fg)" }}>{r.nome_fornecedor ?? r.nome ?? "—"}</div>
          <div className="mono" style={{ fontSize: 11, color: "var(--fg-4)", marginTop: 2 }}>{r.cnpj ?? ""}</div>
        </div>
      )},
      { key: "telefone", label: "Telefone", render: (r) => <span className="mono" style={{ color: "var(--fg-3)", fontSize: 12 }}>{r.telefone ?? "—"}</span> },
      { key: "ativo", label: "Status", width: 100, render: (r) => (
        <span className={"chip " + (r.ativo !== false ? "pos" : "neg")}>{r.ativo !== false ? "Ativo" : "Inativo"}</span>
      )},
    ];
    if (entity === "transportadoras") return [
      { key: "nome", label: "Transportadora", render: (r) => (
        <div>
          <div style={{ color: "var(--fg)" }}>{r.nome_transportadora}</div>
          <div className="mono" style={{ fontSize: 11, color: "var(--fg-4)", marginTop: 2 }}>{r.cnpj ?? ""}</div>
        </div>
      )},
      { key: "media_entrega", label: "Prazo médio", num: true, width: 110, render: (r) => `${r.media_entrega ?? "—"} dia(s)` },
      { key: "frete_kg_base", label: "R$ / kg", num: true, width: 100, render: (r) => r.frete_kg_base != null ? fmt.brl(r.frete_kg_base) : "—" },
      { key: "adicional_volume", label: "R$ / volume", num: true, width: 110, render: (r) => r.adicional_volume != null ? fmt.brl(r.adicional_volume) : "—" },
      { key: "ativo", label: "Status", width: 100, render: (r) => (
        <span className={"chip " + (r.ativo ? "pos" : "neg")}>{r.ativo ? "Ativa" : "Inativa"}</span>
      )},
    ];
    if (entity === "formas") return [
      { key: "forma_pagamento", label: "Forma de pagamento", render: (r) => (
        <div className="row" style={{ gap: 10 }}>
          <span style={{ width: 30, height: 30, borderRadius: 6, background: "var(--bg-1)", border: "1px solid var(--line)", display: "grid", placeItems: "center" }}>
            <I.coins size={14} style={{ color: "var(--fg-2)" }} />
          </span>
          <span style={{ color: "var(--fg)" }}>{r.forma_pagamento}</span>
        </div>
      )},
      { key: "ativo", label: "Status", width: 100, render: (r) => (
        <span className={"chip " + (r.ativo !== false ? "pos" : "neg")}>{r.ativo !== false ? "Ativa" : "Inativa"}</span>
      )},
    ];
    return [
      { key: "nome", label: "Canal de venda", render: (r) => (
        <div className="row" style={{ gap: 10 }}>
          <span style={{ width: 30, height: 30, borderRadius: 6, background: "var(--bg-1)", border: "1px solid var(--line)", display: "grid", placeItems: "center" }}>
            <I.store size={14} style={{ color: "var(--fg-2)" }} />
          </span>
          <div>
            <div style={{ color: "var(--fg)" }}>{r.canal_venda ?? r.nome ?? "—"}</div>
            <div style={{ fontSize: 11, color: "var(--fg-4)", marginTop: 2 }}>{r.tipo_canal ?? ""}</div>
          </div>
        </div>
      )},
      { key: "ativo", label: "Status", width: 100, render: (r) => (
        <span className={"chip " + (r.ativo ? "pos" : "neg")}>{r.ativo ? "Ativo" : "Pausado"}</span>
      )},
    ];
  }, [entity]);

  const filterContent = useMemo(() => {

    if (entity === "clientes" || entity === "fornecedores") {
      return (
        <>
          <Field label="Estado">
            <select value={filters.estado ?? ""} onChange={(e) => setFilters((prev) => ({ ...prev, estado: e.target.value }))}>
              <option value="">Todos</option>
              {(estados.data || []).map((estado) => <option key={estado} value={estado}>{estado}</option>)}
              <option value="NI">Sem estado informado</option>
            </select>
          </Field>
          {(entity === "clientes" || entity === "fornecedores") && (
            <Field label="Status">
              <select value={filters.ativo ?? ""} onChange={(e) => setFilters((prev) => ({ ...prev, ativo: e.target.value }))}>
                <option value="">Todos</option>
                <option value="ativos">Ativos</option>
                <option value="inativos">Inativos</option>
              </select>
            </Field>
          )}
        </>
      );
    }

    if (entity === "produtos" || entity === "canais" || entity === "transportadoras" || entity === "formas") {
      return (
        <Field label="Status">
          <select value={filters.ativo ?? ""} onChange={(e) => setFilters((prev) => ({ ...prev, ativo: e.target.value }))}>
            <option value="">Todos</option>
            <option value="ativos">Ativos</option>
            <option value="inativos">Inativos</option>
          </select>
        </Field>
      );
    }

    return null;
  }, [entity, filters, estados.data]);

  return (
    <Card flush>
      <div style={{ padding: 16 }}>
        <CrudToolbar
          searchPlaceholder={{ clientes: "Buscar por nome, documento, telefone ou cidade", produtos: "Buscar por produto, categoria ou fornecedor",
            fornecedores: "Buscar por nome, CNPJ ou cidade", canais: "Buscar canal", formas: "Buscar forma de pagamento",
            transportadoras: "Buscar transportadora" }[entity]}
          onSearch={setSearch}
          selectedCount={selected.size}
          onAdd={onAdd}
          onEdit={onEdit}
          onDelete={onDelete}
          filterContent={filterContent}
          filterActive={hasActiveFilters}
          onClearFilters={() => setFilters({})}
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
            {!listaPequena && <Pagination page={page} total={total} pageSize={20} onPage={onPage} />}
          </>
        )}
      </div>
    </Card>
  );
}

/* ─── Forms (controlled) ─── */
function AdminForm({ entity, data = {}, onChange }) {
  const set = (field) => (e) => onChange((prev) => ({ ...prev, [field]: e.target.value }));
  const localizacoes = useApi(() => api.admin.localizacoes("", 100), []);
  const categorias = useApi(() => api.admin.categorias("", 100), []);
  const fornecedores = useApi(() => api.admin.fornecedores.list(1, 100), []);

  const localizacaoOptions = (localizacoes.data ?? []).map((item) => ({
    value: item.id,
    label: `${item.cidade} · ${item.estado}${item.regiao ? ` · ${item.regiao}` : ""}`,
  }));
  const categoriaOptions = (categorias.data ?? []).map((item) => ({
    value: item.id,
    label: `${item.categoria}${item.subcategoria ? ` · ${item.subcategoria}` : ""}`,
  }));
  // Fornecedor inativo não aparece para novos produtos, mas continua se já for o do produto.
  const fornecedorOptions = (fornecedores.data?.data ?? fornecedores.data?.items ?? fornecedores.data ?? [])
    .filter((item) => item.ativo !== false || String(item.id) === String(data.id_fornecedor ?? ""))
    .map((item) => ({
    value: item.id,
    label: item.nome_fornecedor ?? item.nome ?? `Fornecedor ${item.id}`,
  }));

  if (entity === "clientes") return (
    <>
      <Field label="Nome completo"><input value={data.nome ?? ""} onChange={set("nome")} placeholder="Ex.: Studio Allure SP" /></Field>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="Documento"><input value={data.documento ?? ""} onChange={set("documento")} placeholder="CPF / CNPJ" /></Field>
        <Field label="Sexo">
          <select value={data.sexo ?? ""} onChange={set("sexo")}>
            <option value="">Selecione</option>
            <option value="F">Feminino</option>
            <option value="M">Masculino</option>
            <option value="O">Outro</option>
          </select>
        </Field>
      </div>
      <Field label="Telefone"><input value={data.telefone ?? ""} onChange={set("telefone")} placeholder="(11) 9 0000-0000" /></Field>
      <Field label="Localizacao">
        <SearchSelect
          value={data.fk_localizacao ?? ""}
          onChange={(value) => onChange((prev) => ({ ...prev, fk_localizacao: value }))}
          options={localizacaoOptions}
          placeholder="Buscar cidade ou estado"
        />
      </Field>
      <Field label="Endereço completo"><textarea rows={2} value={data.endereco_completo ?? ""} onChange={set("endereco_completo")} placeholder="Rua, número, bairro, cidade, estado" /></Field>
      <Field label="Status">
        <select value={String(data.ativo ?? true)} onChange={set("ativo")}>
          <option value="true">Ativo (aparece na venda)</option>
          <option value="false">Inativo (mantém o histórico)</option>
        </select>
      </Field>
    </>
  );
  if (entity === "produtos") return (
    <>
      <Field label="Nome do produto"><input value={data.nome_produto ?? ""} onChange={set("nome_produto")} placeholder="Ex.: Cadeira Bella Reclinável" /></Field>
      <Field label="Descrição"><textarea rows={2} value={data.descricao ?? ""} onChange={set("descricao")} /></Field>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="Custo unitário"><input value={data.custo_unitario ?? ""} onChange={set("custo_unitario")} placeholder="R$ 0,00" /></Field>
        <Field label="Peso (kg)"><input value={data.peso_kg ?? ""} onChange={set("peso_kg")} placeholder="0,00" /></Field>
      </div>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="Estoque mín."><input type="number" value={data.estoque_min ?? 0} onChange={set("estoque_min")} /></Field>
        <Field label="Estoque máx."><input type="number" value={data.estoque_max ?? ""} onChange={set("estoque_max")} /></Field>
      </div>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="Categoria">
          <SearchSelect
            value={data.id_categoria ?? ""}
            onChange={(value) => onChange((prev) => ({ ...prev, id_categoria: value }))}
            options={categoriaOptions}
            placeholder="Buscar categoria"
          />
        </Field>
        <Field label="Fornecedor">
          <SearchSelect
            value={data.id_fornecedor ?? ""}
            onChange={(value) => onChange((prev) => ({ ...prev, id_fornecedor: value }))}
            options={fornecedorOptions}
            placeholder="Buscar fornecedor"
          />
        </Field>
      </div>
      <Field label="Ativo">
        <select value={String(data.ativo ?? true)} onChange={set("ativo")}><option value="true">Ativo</option><option value="false">Inativo</option></select>
      </Field>
    </>
  );
  if (entity === "fornecedores") return (
    <>
      <Field label="Nome fornecedor"><input value={data.nome_fornecedor ?? ""} onChange={set("nome_fornecedor")} placeholder="Ex.: MD Industrial" /></Field>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="CNPJ"><input value={data.cnpj ?? ""} onChange={set("cnpj")} placeholder="00.000.000/0000-00" /></Field>
        <Field label="Telefone"><input value={data.telefone ?? ""} onChange={set("telefone")} /></Field>
      </div>
      <Field label="Localizacao">
        <SearchSelect
          value={data.id_localizacao ?? ""}
          onChange={(value) => onChange((prev) => ({ ...prev, id_localizacao: value }))}
          options={localizacaoOptions}
          placeholder="Buscar cidade ou estado"
        />
      </Field>
      <Field label="Endereço completo"><textarea rows={2} value={data.endereco_completo ?? ""} onChange={set("endereco_completo")} /></Field>
      <Field label="Status">
        <select value={String(data.ativo ?? true)} onChange={set("ativo")}>
          <option value="true">Ativo (aparece na compra)</option>
          <option value="false">Inativo (mantém o histórico)</option>
        </select>
      </Field>
    </>
  );
  if (entity === "transportadoras") return (
    <>
      <Field label="Nome"><input value={data.nome_transportadora ?? ""} onChange={set("nome_transportadora")} placeholder="Ex.: JadLog" /></Field>
      <div className="grid grid-2" style={{ gap: 12 }}>
        <Field label="CNPJ"><input value={data.cnpj ?? ""} onChange={set("cnpj")} placeholder="00.000.000/0000-00" /></Field>
        <Field label="Telefone"><input value={data.telefone ?? ""} onChange={set("telefone")} /></Field>
      </div>
      <div className="grid grid-3" style={{ gap: 12 }}>
        <Field label="Prazo médio (dias)"><input type="number" min="0" value={data.media_entrega ?? ""} onChange={set("media_entrega")} /></Field>
        <Field label="Preço por kg (R$)"><input inputMode="decimal" value={data.frete_kg_base ?? ""} onChange={set("frete_kg_base")} placeholder="5,00" /></Field>
        <Field label="Por volume (R$)"><input inputMode="decimal" value={data.adicional_volume ?? ""} onChange={set("adicional_volume")} placeholder="2,00" /></Field>
      </div>
      <div className="hint" style={{ marginBottom: 12 }}>
        Na venda, o frete = (peso × preço por kg + unidades × valor por volume) × distância
        (mesma cidade ×1; mesmo estado ×1,2; mesma região ×1,5; outra região ×2). O prazo soma 0 a 4 dias pela distância.
      </div>
      <Field label="Status">
        <select value={String(data.ativo ?? true)} onChange={set("ativo")}><option value="true">Ativa (aparece na venda)</option><option value="false">Inativa</option></select>
      </Field>
    </>
  );
  if (entity === "formas") return (
    <>
      <Field label="Nome da forma de pagamento" hint="Ex.: Crediário, Vale-presente. Não pode repetir uma que já existe.">
        <input value={data.forma_pagamento ?? ""} onChange={set("forma_pagamento")} placeholder="Ex.: Crediário" />
      </Field>
      <Field label="Status">
        <select value={String(data.ativo ?? true)} onChange={set("ativo")}>
          <option value="true">Ativa (aparece na venda)</option>
          <option value="false">Inativa (mantém o histórico)</option>
        </select>
      </Field>
    </>
  );
  return (
    <>
      <Field label="Nome do canal"><input value={data.canal_venda ?? ""} onChange={set("canal_venda")} /></Field>
      <Field label="Tipo de canal">
        <select value={data.tipo_canal ?? ""} onChange={set("tipo_canal")}>
          <option value="">Selecione</option><option>Online</option><option>Físico</option><option>Híbrido</option><option>Marketplace</option>
        </select>
      </Field>
      <Field label="Status">
        <select value={String(data.ativo ?? true)} onChange={set("ativo")}><option value="true">Ativo</option><option value="false">Pausado</option></select>
      </Field>
    </>
  );
}
