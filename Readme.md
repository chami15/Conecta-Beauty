# PI - Conecta Beauty
## Integrantes

| Bernardo Cunha Tassini | 2041382511011 |
| Nathan Ferreira Alexandre Lima | 2041382511027 |
| Samuel Passoni da Silva | 2041382511034 |
| Vitor Augusto Alexandre Vieira | 2041382511029 |

--- 

## Para acessar o data warehouse
A criação das tabelas e das views materializadas estão no caminho backend/sql/banco, e estão dividios em 4 schemas: `financeiro`, `estoque`, `administrativo` e `geral`.

## Para visualizar o banco em diagrama
Pegue o arquivo que esta em docs, chamado conecta_beauty e suba para o drawio

---

## Requisitos funcionais

### Stored Procedures
- 1. **analisar_vendas_dinamico**
 A procedure analisar_vendas_dinamico foi criada com os parametros data_inicio, data_fim, dimensao e top, sendo chamada assim `CALL financeiro.analisar_vendas_dinamico(data_inicio, data_fim, dimensao, top)`. Foi feita com um cursor não vinculado (REFCURSOR) + query dinâmica que calcula o faturamento total por dimensão, sendo elas: `produto`, `cliente`, `categoria` ou `canal` e gera um ranking com a quantidade de itens que o parametro `top` recebeu.

**Estatística calculada:** soma de `valor_total` de `fato_venda`, agrupada pela dimensão escolhida, ordenada de forma decrescente e limitada ao `top` N — produzindo um ranking de faturamento por produto, cliente, categoria ou canal de venda.

| Dimensão | Tabelas no Cursor | Colunas utilizadas |
|----------|-------------------|--------------------|
| `produto` | `fato_venda` + `dim_produtos` + `dim_tempo` | `fk_produto`, `valor_total`, `nome_produto`, `data` |
| `cliente` | `fato_venda` + `dim_clientes` + `dim_tempo` | `fk_cliente`, `valor_total`, `nome`, `data` |
| `categoria` | `fato_venda` + `dim_produtos` + `dim_categoria_produto` + `dim_tempo` | `fk_produto`, `valor_total`, `id_categoria`, `categoria`, `data` |
| `canal` | `fato_venda` + `dim_canal_venda` + `dim_tempo` | `fk_canal_venda`, `valor_total`, `canal_venda`, `data` |

> **Relevância:** Identifica produtos mais vendidos, clientes mais lucrativos e canais mais eficientes em qualquer recorte de período.

- 2. **atualizar_cubos_olap**
Foi criado com o objetivo de atualizar as 4 Materialized Views: `cubo_vendas`, `cubo_estoque`, `cubo_dre` e `cubo_frete`, executando `REFRESH MATERIALIZED VIEW` em cada uma, na ordem correta. O `CONCURRENTLY` (que não bloqueia leituras) exigiria um índice único em cada cubo, e os cubos usam ROLLUP, sem chave única; com o volume do projeto o refresh leva milissegundos.

> **Relevância:** As Materialized Views são a camada OLAP do projeto — sem atualização periódica, os cubos ficam com dados desatualizados. A procedure centraliza esse refresh em uma única chamada, garantindo consistência entre todos os cubos e simplificando a manutenção operacional.

---

### Triggers
- 1. `trg_auditoria_vendas (AFTER INSERT OR UPDATE OR DELETE)`

**Situação de disparo:** ativado automaticamente após qualquer `INSERT`, `UPDATE` ou `DELETE` na tabela `financeiro.fato_venda`.

**Ação automática:** insere um registro na tabela `financeiro.auditoria_vendas` com as colunas: `id_venda`, `acao` (INSERT/UPDATE/DELETE), `usuario` (usuário PostgreSQL ativo), `data_hora` (timestamp automático), `valor_anterior` e `valor_novo` — ambos mapeados da coluna `valor_total` de `fato_venda`.

> **Benefício:** Rastreabilidade completa de todas as alterações financeiras, segurança contra fraude e compliance — qualquer modificação no faturamento fica registrada com usuário, horário e os valores antes e depois da operação.

- 2. `trg_atualizar_saldo (BEFORE INSERT)`

**Situação de disparo:** ativado automaticamente antes de cada `INSERT` na tabela `estoque.fato_movimentacao_estoque`.

**Ação automática:** consulta o `saldo_atual` mais recente do produto via `fk_produto`, obtém a natureza da movimentação (`ENTRADA` ou `SAÍDA`) a partir de `dim_tipo_movimentacao.natureza`, preenche automaticamente as colunas `saldo_anterior` e `saldo_atual` da nova linha, e **lança exceção bloqueando a operação** caso `saldo_atual` resultante seja negativo.

> **Benefício:** Integridade total dos dados de estoque — o saldo é sempre calculado automaticamente sem depender da aplicação, e saídas que causariam estoque negativo são rejeitadas na camada do banco, prevenindo ruptura de produtos e inconsistências operacionais.

---

## Materialized Views (Cubos OLAP)

| Cubo | Esquema | Métricas Principais |
|------|---------|---------------------|
| `cubo_vendas` | financeiro | Faturamento, ticket médio, itens por pedido |
| `cubo_estoque` | estoque | Entradas/saídas, giro de estoque, custo médio |
| `cubo_dre` | financeiro | Receitas, despesas, margem de resultado |
| `cubo_frete` | estoque | Frete médio, taxa de avaria, custo por kg |

---

## Operacional x gerencial

O frontend é a ferramenta do dia a dia dos funcionários; as análises para a gestão decidir ficam no **Power BI**.

- **Vendas:** registra pedidos e acompanha o andamento (Pendente → Confirmado → Enviado → Entregue,
  ou Cancelado). Cada venda é gravada numa única transação no mesmo padrão do ERP: `fato_pedido`,
  `fato_venda` (um registro por item), saída de estoque "Venda" (o trigger `trg_atualizar_saldo` recusa
  venda sem saldo), receita "Venda pedido #N" e custo "CMV pedido #N" em `fato_transacao_financeira`.
  Toda venda nasce **Pendente** (receita "Prevista"); confirmar deixa a receita "Confirmada" e entregar
  marca como "Paga"; cancelar devolve os itens ao estoque e cancela as transações.
  **Frete:** ao escolher "Enviar por transportadora", o sistema cota todas as transportadoras ativas
  (preço e prazo) para a cidade do cliente: valor = (peso × R$/kg + unidades × R$/volume) × distância
  (mesma cidade ×1; mesmo estado ×1,2; mesma região ×1,5; outra região ×2). O frete é gravado com a venda
  e acompanha o pedido (Enviado → Em Trânsito, Entregue → Entregue, cancelado → removido ou Devolvido).
  API: `/api/vendas` (consultas em `backend/sql/pedidos.sql`).
- **Financeiro:** contas a receber e a pagar (vencidas, hoje, próximos 7 dias, pagas/recebidas no mês) e o
  extrato, com filtro de data e categoria. As despesas (folha, impostos, aluguel, provisões...) são lançadas
  em Contas a pagar com categoria e alimentam o **DRE** (receita, CMV, lucro bruto, despesas e resultado,
  mês a mês). **Nova compra de mercadoria** lança a conta a pagar e dá entrada dos produtos no estoque
  numa transação só (no DRE a compra não é despesa: o custo entra como CMV quando o produto é vendido).
  API: `/api/financeiro/contas`, `/api/financeiro/compras` e `/api/financeiro/dre`.
- **Administrativo:** cadastros de clientes, produtos, fornecedores, canais, formas de pagamento e
  transportadoras (com as tarifas usadas no frete),
  com busca e filtros feitos no banco.
- **Estoque:** painel do dia com os produtos a repor (de 5 em 5, com atalho para comprar), entradas x saídas
  dos últimos 6 meses e os produtos que mais saíram. Em Produtos em estoque: busca, situação (repor agora,
  baixo, normal, excesso), **Comprar** e **Contagem** (o funcionário informa o que contou na prateleira e o
  sistema grava a diferença como ajuste de inventário). Toda venda gera a saída "Venda" e todo
  cancelamento a entrada "Devolução Cliente" em movimentações.
- **Faturamento:** pedido cancelado não conta como faturamento em nenhuma tela, nos cubos nem na gold.
- **Erros:** o backend traduz erros do banco em mensagens claras (`backend/utils/erros.py`) e a tela mostra
  um cartão com o que aconteceu e o que fazer (401, 403, 404, 409, 422, 500, 503, sem conexão...).
- **Power BI em dia:** depois de cada venda, mudança de status ou baixa de conta, a API atualiza os
  cubos OLAP em segundo plano (`backend/utils/cubos.py`). Quem lê as tabelas ou os cubos vê a venda no
  próximo "Atualizar" do Power BI; a camada gold só muda quando a Function roda (todo dia às 6h ou pela URL).

---

# **Para replicar o projeto**

### Pré-requisitos
- Python 3.12+
- Node.js 18+
- PostgreSQL 15

### Banco de dados
Crie um banco PostgreSQL e execute os arquivos na ordem abaixo:

```
backend/sql/banco/tabelas.sql
backend/sql/banco/views.sql
backend/sql/banco/trigger.sql
backend/sql/banco/procedure.sql
backend/sql/banco/ml.sql
```

Banco que já existia antes da versão 3 (ex.: o do Azure): rode também `backend/sql/banco/migracao_v3.sql`
uma vez (formas de pagamento livres, categoria das contas e `cubo_vendas` sem pedidos cancelados).

Para fechar os pedidos e as receitas antigos (antes de 2026) que o ERP gerado deixou em aberto:
`python scripts/seed/fechar_historico.py` (só mostra), depois `--executar`; `--desfazer` volta tudo.

Opcional: `scripts/seed/tarifas_transportadoras.sql` dá tarifas diferentes às transportadoras (quem entrega
mais rápido cobra mais), para a cotação de frete variar entre elas.

### Variáveis de ambiente
Copie o arquivo de exemplo e preencha com as credenciais do banco:

```bash
cd backend
cp .env.example .env
```

### Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
```

### Frontend
```bash
cd frontend
npm i
npm run conecta
```

### Treinar o modelo de ML
Com o backend rodando, execute uma requisição para treinar o modelo:

```bash
curl -X POST http://localhost:8000/api/ml/treinar
```

**ou** rode o modelo antes de iniciar

```bash
cd backend/app/ml && python treinar.py

```

### Rodar os testes de infraestrutura
Com o backend e o frontend rodando em terminas separado, execute:

```bash
cd backend
python tests/run_all.py
```