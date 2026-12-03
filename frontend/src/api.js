const BASE = "";

function withQuery(path, query = {}) {
  const search = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  });
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

// Erro da API com o status HTTP: a tela usa o status para explicar o que houve e o que fazer
// (componente ErrorCard em components/ui.jsx).
export class ApiError extends Error {
  constructor(status, message, campos) {
    super(message);
    this.status = status;
    this.campos = campos || [];
  }
}

async function handleError(res) {
  let detail = "";
  let campos = [];
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") {
      detail = body.detail;
    } else if (Array.isArray(body?.detail)) {
      detail = body.detail.map((d) => d.msg ?? String(d)).join("; ");
    }
    if (Array.isArray(body?.campos)) campos = body.campos;
  } catch (_) {
    // Sem JSON: normalmente o backend está fora do ar e quem respondeu foi o proxy.
    if (res.status >= 500) throw new ApiError(503, "O servidor da aplicação não respondeu.");
  }
  throw new ApiError(res.status, detail, campos);
}

// fetch só falha sozinho quando não há conexão (servidor desligado, internet fora).
async function chamar(path, init) {
  try {
    return await fetch(BASE + path, init);
  } catch (_) {
    throw new ApiError(0, "Não foi possível conectar ao servidor.");
  }
}

async function get(path) {
  const res = await chamar(path);
  if (!res.ok) await handleError(res);
  return res.json();
}

async function post(path, body) {
  const res = await chamar(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) await handleError(res);
  return res.json();
}

async function put(path, body) {
  const res = await chamar(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) await handleError(res);
  return res.json();
}

async function del(path) {
  const res = await chamar(path, { method: "DELETE" });
  if (!res.ok) await handleError(res);
  return res.json();
}

// ─── Início ──────────────────────────────────────────────
export const api = {
  inicio: {
    kpis: (filters) => get(withQuery("/api/inicio/kpis", filters)),
    faturamentoDiario: (filters) => get(withQuery("/api/inicio/faturamento-diario", filters)),
    pedidosPorStatus: (filters) => get(withQuery("/api/inicio/pedidos-por-status", filters)),
    topProdutos: (filters) => get(withQuery("/api/inicio/top-produtos", filters)),
    saude: (filters) => get(withQuery("/api/inicio/saude", filters)),
  },

  // ─── Vendas (operação) ─────────────────────────────────
  vendas: {
    clientes: (search = "", limit = 30) => get(withQuery("/api/vendas/opcoes/clientes", { search, limit })),
    produtos: (search = "", limit = 30) => get(withQuery("/api/vendas/opcoes/produtos", { search, limit })),
    pedidos: (page = 1, size = 15, status, filtros = {}) => get(withQuery("/api/vendas/pedidos", { page, page_size: size, status, ...filtros })),
    pedido: (numero) => get(`/api/vendas/pedidos/${numero}`),
    criar: (body) => post("/api/vendas/pedidos", body),
    cotarFrete: (body) => post("/api/vendas/frete/cotacao", body),
    status: (numero, status_pedido) => put(`/api/vendas/pedidos/${numero}/status`, { status_pedido }),
  },

  // ─── Administrativo ────────────────────────────────────
  admin: {
    // Transportadoras: cadastro no Administrativo (a tabela continua no schema estoque)
    transportadoras: {
      list: () => get("/api/estoque/transportadoras"),
      get: (id) => get(`/api/estoque/transportadoras/${id}`),
      create: (body) => post("/api/estoque/transportadoras", body),
      update: (id, body) => put(`/api/estoque/transportadoras/${id}`, body),
      delete: (id) => del(`/api/estoque/transportadoras/${id}`),
    },
    // Formas de pagamento: cadastro no Administrativo (a tabela continua no schema financeiro)
    formas: {
      list: () => get("/api/financeiro/formas-pagamento"),
      get: (id) => get(`/api/financeiro/formas-pagamento/${id}`),
      create: (body) => post("/api/financeiro/formas-pagamento", body),
      update: (id, body) => put(`/api/financeiro/formas-pagamento/${id}`, body),
      delete: (id) => del(`/api/financeiro/formas-pagamento/${id}`),
    },
    kpis: (filters) => get(withQuery("/api/admin/kpis", filters)),
    canaisPorVenda: (filters) => get(withQuery("/api/admin/canais-por-venda", filters)),
    clientesPorRegiao: (filters) => get(withQuery("/api/admin/clientes-por-regiao", filters)),
    atualizarCubos: () => post("/api/admin/atualizar-cubos"),
    localizacoes: (search = "", limit = 50) => get(withQuery("/api/admin/localizacoes", { search, limit })),
    estados: () => get("/api/admin/estados"),
    categorias: (search = "", limit = 50) => get(withQuery("/api/admin/categorias", { search, limit })),

    clientes: {
      list: (page = 1, size = 20, filtros = {}) => get(withQuery("/api/admin/clientes", { page, page_size: size, ...filtros })),
      get: (id) => get(`/api/admin/clientes/${id}`),
      create: (body) => post("/api/admin/clientes", body),
      update: (id, body) => put(`/api/admin/clientes/${id}`, body),
      delete: (id) => del(`/api/admin/clientes/${id}`),
    },

    produtos: {
      list: (page = 1, size = 20, filtros = {}) => get(withQuery("/api/admin/produtos", { page, page_size: size, ...filtros })),
      get: (id) => get(`/api/admin/produtos/${id}`),
      create: (body) => post("/api/admin/produtos", body),
      update: (id, body) => put(`/api/admin/produtos/${id}`, body),
      delete: (id) => del(`/api/admin/produtos/${id}`),
    },

    fornecedores: {
      list: (page = 1, size = 20, filtros = {}) => get(withQuery("/api/admin/fornecedores", { page, page_size: size, ...filtros })),
      get: (id) => get(`/api/admin/fornecedores/${id}`),
      create: (body) => post("/api/admin/fornecedores", body),
      update: (id, body) => put(`/api/admin/fornecedores/${id}`, body),
      delete: (id) => del(`/api/admin/fornecedores/${id}`),
    },

    canais: {
      list: () => get("/api/admin/canais"),
      get: (id) => get(`/api/admin/canais/${id}`),
      create: (body) => post("/api/admin/canais", body),
      update: (id, body) => put(`/api/admin/canais/${id}`, body),
      delete: (id) => del(`/api/admin/canais/${id}`),
    },
  },

  // ─── Financeiro ────────────────────────────────────────
  financeiro: {
    kpis: (filters) => get(withQuery("/api/financeiro/kpis", filters)),
    receitaVsDespesa: (filters) => get(withQuery("/api/financeiro/receita-vs-despesa", filters)),
    mixPagamento: (filters) => get(withQuery("/api/financeiro/mix-pagamento", filters)),

    transacoes: {
      list: (page = 1, size = 20) => get(`/api/financeiro/transacoes?page=${page}&page_size=${size}`),
      get: (id) => get(`/api/financeiro/transacoes/${id}`),
      create: (body) => post("/api/financeiro/transacoes", body),
      update: (id, body) => put(`/api/financeiro/transacoes/${id}`, body),
      delete: (id) => del(`/api/financeiro/transacoes/${id}`),
    },

    dre: (filters) => get(withQuery("/api/financeiro/dre", filters)),
    compras: {
      create: (body) => post("/api/financeiro/compras", body),
    },
    contas: {
      resumo: () => get("/api/financeiro/contas/resumo"),
      list: (tipo, situacao, page = 1, size = 15, filtros = {}) => get(withQuery("/api/financeiro/contas", { tipo, situacao, page, page_size: size, ...filtros })),
      categorias: () => get("/api/financeiro/contas/categorias"),
      create: (body) => post("/api/financeiro/contas", body),
      baixar: (id, body = {}) => put(`/api/financeiro/contas/${id}/baixa`, body),
      cancelar: (id) => put(`/api/financeiro/contas/${id}/cancelar`),
    },

    formasPagamento: {
      list: () => get("/api/financeiro/formas-pagamento"),
      get: (id) => get(`/api/financeiro/formas-pagamento/${id}`),
      create: (body) => post("/api/financeiro/formas-pagamento", body),
      update: (id, body) => put(`/api/financeiro/formas-pagamento/${id}`, body),
      delete: (id) => del(`/api/financeiro/formas-pagamento/${id}`),
    },
  },

  // ─── Estoque ───────────────────────────────────────────
  estoque: {
    kpis: () => get("/api/estoque/kpis"),
    movimentacoesPorDia: (filters) => get(withQuery("/api/estoque/movimentacoes-por-dia", filters)),
    performanceTransportadoras: (filters) => get(withQuery("/api/estoque/performance-transportadoras", filters)),
    skusPontoCritico: () => get("/api/estoque/skus-ponto-critico"),
    calorMovimentacao: (filters) => get(withQuery("/api/estoque/calor-movimentacao", filters)),

    saldos: (page = 1, size = 20, filtros = {}) => get(withQuery("/api/estoque/saldos", { page, page_size: size, ...filtros })),
    entradasSaidasMensal: (meses = 6) => get(withQuery("/api/estoque/entradas-saidas-mensal", { meses })),
    topSaidas: (dias = 30, limite = 5) => get(withQuery("/api/estoque/top-saidas", { dias, limite })),
    inventario: (body) => post("/api/estoque/inventario", body),
    tiposMovimentacao: () => get("/api/estoque/tipos-movimentacao"),

    movimentacoes: {
      list: (page = 1, size = 20) => get(`/api/estoque/movimentacoes?page=${page}&page_size=${size}`),
      get: (id) => get(`/api/estoque/movimentacoes/${id}`),
      create: (body) => post("/api/estoque/movimentacoes", body),
      delete: (id) => del(`/api/estoque/movimentacoes/${id}`),
    },

    fretes: {
      list: (page = 1, size = 20) => get(`/api/estoque/fretes?page=${page}&page_size=${size}`),
      get: (id) => get(`/api/estoque/fretes/${id}`),
      create: (body) => post("/api/estoque/fretes", body),
      update: (id, body) => put(`/api/estoque/fretes/${id}`, body),
      delete: (id) => del(`/api/estoque/fretes/${id}`),
      emAndamento: (page = 1, size = 10) => get(withQuery("/api/estoque/fretes/em-andamento", { page, page_size: size })),
      mudarStatus: (id, status_frete, houve_avaria = null) => put(`/api/estoque/fretes/${id}/status`, { status_frete, houve_avaria }),
    },

    transportadoras: {
      list: () => get("/api/estoque/transportadoras"),
      get: (id) => get(`/api/estoque/transportadoras/${id}`),
      create: (body) => post("/api/estoque/transportadoras", body),
      update: (id, body) => put(`/api/estoque/transportadoras/${id}`, body),
      delete: (id) => del(`/api/estoque/transportadoras/${id}`),
    },
  },

  // ─── Analytics / Estatísticas ─────────────────────────
  analytics: {
    tendencia: (filters) => get(withQuery("/api/analytics/inicio/tendencia", filters)),
    distribuicaoVendas: (filters) => get(withQuery("/api/analytics/inicio/distribuicao-vendas", filters)),
    anovaTrimetres: (filters) => get(withQuery("/api/analytics/financeiro/anova-trimestres", filters)),
    intervaloConfianca: (filters) => get(withQuery("/api/analytics/financeiro/intervalo-confianca", filters)),
    anovaCanais: (filters) => get(withQuery("/api/analytics/admin/anova-canais", filters)),
    correlacaoEstoque: (filters) => get(withQuery("/api/analytics/estoque/correlacao", filters)),
    descritivasProdutos: (filters) => get(withQuery("/api/analytics/estoque/descritivas", filters)),
  },

  // ─── ML (só a previsão usada no gráfico do Início; o resto fica no Power BI) ───
  ml: {
    previsao: (horizonte = 3) => get(`/api/ml/previsao?horizonte=${horizonte}`),
  },
};
