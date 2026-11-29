import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./css/global.css";
import "./css/App.css";
import "./css/components.css";

// Sem React.StrictMode: no modo de desenvolvimento (npm run conecta) ele monta cada componente
// duas vezes, e a animação de entrada do ApexCharts, agendada na primeira montagem, rodava sobre
// um gráfico já descartado ("Cannot read properties of null (reading 'node')" no console).
ReactDOM.createRoot(document.getElementById("root")).render(<App />);
