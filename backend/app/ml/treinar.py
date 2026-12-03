"""
Script de treinamento do MLPRegressor para previsão de faturamento mensal.

Pode ser executado diretamente:
    python -m app.ml.treinar

Ou importado como função:
    from app.ml.treinar import treinar_modelo
"""

from pathlib import Path
import sys
raiz = str(Path(__file__).resolve().parent.parent.parent)
sys.path.append(raiz)

import calendar
import os
import numpy as np
import joblib
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import TimeSeriesSplit
from sklearn.metrics import mean_absolute_error, mean_squared_error
from utils.query_executor import executar_query

# ML_ARTIFACTS_DIR troca a pasta (ex.: /tmp na Azure Function, onde o código é somente leitura).
MODEL_DIR = os.getenv("ML_ARTIFACTS_DIR") or os.path.dirname(__file__)
MODEL_PATH = os.path.join(MODEL_DIR, "modelo.pkl")
SCALER_X_PATH = os.path.join(MODEL_DIR, "scaler_x.pkl")
SCALER_Y_PATH = os.path.join(MODEL_DIR, "scaler_y.pkl")
META_PATH = os.path.join(MODEL_DIR, "meta.pkl")

N_LAGS = 3
HORIZONTE_BANCO = 6  # meses à frente gravados em ml.previsao_faturamento (Power BI)


def construir_features(serie: list[float], meses: list[int]) -> tuple[np.ndarray, np.ndarray]:
    """
    Recebe série temporal ordenada de faturamento mensal e o mês (1-12) de cada ponto.
    Retorna (X, y) com features:
      - lag_1, lag_2, lag_3  (valores anteriores)
      - mes_sin, mes_cos     (codificação cíclica do mês)
      - t                    (índice temporal normalizado)
    """
    n = len(serie)
    X_rows, y_rows = [], []

    for i in range(N_LAGS, n):
        lags = [serie[i - j] for j in range(1, N_LAGS + 1)]
        mes = meses[i]
        mes_sin = np.sin(2 * np.pi * mes / 12)
        mes_cos = np.cos(2 * np.pi * mes / 12)
        t_norm = i / n
        X_rows.append(lags + [mes_sin, mes_cos, t_norm])
        y_rows.append(serie[i])

    return np.array(X_rows, dtype=float), np.array(y_rows, dtype=float)


def meses_completos(rows: list[dict]) -> list[dict]:
    """Descarta o primeiro e o último mês quando a série começa/termina no meio do mês.

    Um mês com poucos dias de venda (ex.: dados até 11/09) aparece como uma queda
    brusca de faturamento, que o modelo aprenderia como tendência.
    """
    rows = list(rows)
    if rows and rows[0]["primeiro_dia"].day > 1:
        rows = rows[1:]
    if rows:
        ultimo = rows[-1]["ultimo_dia"]
        if ultimo.day < calendar.monthrange(ultimo.year, ultimo.month)[1]:
            rows = rows[:-1]
    return rows


def ultimo_mes_completo():
    """(ano, mes) do último mês fechado com vendas no banco: é até onde o modelo deveria ir."""
    rows = executar_query("analytics:faturamento_mensal_ml")
    rows = meses_completos(sorted(rows, key=lambda r: (int(r["ano"]), int(r["mes"]))))
    return (int(rows[-1]["ano"]), int(rows[-1]["mes"])) if rows else None


def gravar_previsao_banco(resultado: dict) -> int:
    """Regrava ml.previsao_faturamento com o real x previsto de cada mês e os próximos meses.

    Se a tabela ainda não existir (backend/sql/banco/ml.sql não aplicado), só avisa:
    o treino continua valendo para a API.
    """
    from utils.db import Database

    linhas = [
        (h["ano"], h["mes"], "historico", h["faturamento_real"], h["faturamento_ajustado"], None, None)
        for h in resultado["historico"]
    ] + [
        (p["ano"], p["mes"], "previsao", None, p["faturamento_previsto"], p["ic_lower"], p["ic_upper"])
        for p in resultado["previsoes"]
    ]
    with Database() as db:
        db.execute("SELECT to_regclass('ml.previsao_faturamento')")
        if db.fetchone()[0] is None:
            print("[AVISO] ml.previsao_faturamento não existe: rode backend/sql/banco/ml.sql. Previsão não gravada.")
            return 0
        db.execute("TRUNCATE ml.previsao_faturamento")
        db.execute_values(
            """INSERT INTO ml.previsao_faturamento
               (ano, mes, data, tipo, faturamento_real, faturamento_previsto, ic_inferior, ic_superior)
               SELECT v.ano, v.mes, make_date(v.ano, v.mes, 1), v.tipo, v.real, v.previsto, v.ic_inf, v.ic_sup
               FROM (VALUES %s) AS v(ano, mes, tipo, real, previsto, ic_inf, ic_sup)""",
            linhas,
        )
        db.commit()
    return len(linhas)


def treinar_modelo() -> dict:
    rows = executar_query("analytics:faturamento_mensal_ml")
    rows_sorted = meses_completos(sorted(rows, key=lambda r: (int(r["ano"]), int(r["mes"]))))

    if len(rows_sorted) < N_LAGS + 4:
        raise ValueError(
            f"Dados insuficientes para treinar (mínimo {N_LAGS + 4} meses, "
            f"encontrado {len(rows_sorted)})"
        )

    serie = [float(r["faturamento"]) for r in rows_sorted]
    meses_meta = [(int(r["ano"]), int(r["mes"])) for r in rows_sorted]

    X, y = construir_features(serie, [m for _, m in meses_meta])

    scaler_x = StandardScaler()
    scaler_y = StandardScaler()

    X_scaled = scaler_x.fit_transform(X)
    y_scaled = scaler_y.fit_transform(y.reshape(-1, 1)).ravel()

    modelo = MLPRegressor(
        hidden_layer_sizes=(64, 32),
        activation="relu",
        solver="adam",
        max_iter=2000,
        learning_rate_init=0.001,
        early_stopping=True,
        validation_fraction=0.15,
        n_iter_no_change=30,
        random_state=42,
    )

    # Validação cruzada em série temporal (sem data leakage)
    tscv = TimeSeriesSplit(n_splits=min(3, len(X) // 4))
    maes, rmses = [], []
    for train_idx, val_idx in tscv.split(X_scaled):
        modelo_cv = MLPRegressor(
            hidden_layer_sizes=(64, 32),
            activation="relu",
            solver="adam",
            max_iter=1000,
            random_state=42,
        )
        modelo_cv.fit(X_scaled[train_idx], y_scaled[train_idx])
        preds_scaled = modelo_cv.predict(X_scaled[val_idx])
        preds = scaler_y.inverse_transform(preds_scaled.reshape(-1, 1)).ravel()
        real = y[val_idx]
        maes.append(mean_absolute_error(real, preds))
        rmses.append(np.sqrt(mean_squared_error(real, preds)))

    # Treino final com todos os dados
    modelo.fit(X_scaled, y_scaled)

    # Persiste artefatos
    os.makedirs(MODEL_DIR, exist_ok=True)
    joblib.dump(modelo, MODEL_PATH)
    joblib.dump(scaler_x, SCALER_X_PATH)
    joblib.dump(scaler_y, SCALER_Y_PATH)

    meta = {
        "serie": serie,
        "meses_meta": meses_meta,
        "mae_cv": float(np.mean(maes)),
        "rmse_cv": float(np.mean(rmses)),
        "n_amostras": len(serie),
    }
    joblib.dump(meta, META_PATH)

    # Real x previsto de cada mês e os próximos meses, no banco, para o Power BI.
    from app.ml import predictor
    predictor.recarregar()
    previsoes_gravadas = gravar_previsao_banco(predictor.prever(horizonte=HORIZONTE_BANCO))

    return {
        "status": "ok",
        "n_amostras": len(serie),
        "mae_cv": round(float(np.mean(maes)), 2),
        "rmse_cv": round(float(np.mean(rmses)), 2),
        "iteracoes": int(modelo.n_iter_),
        "previsoes_gravadas": previsoes_gravadas,
    }


if __name__ == "__main__":
    resultado = treinar_modelo()
    print("Modelo treinado com sucesso:")
    for k, v in resultado.items():
        print(f"  {k}: {v}")
