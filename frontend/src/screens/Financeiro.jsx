import { useState } from "react";
import { I } from "../components/icons";
import { SegmentedNav } from "../components/ui";
import "../css/Financeiro.css";
import FinanceiroContas from "./FinanceiroContas";
import FinanceiroDRE from "./FinanceiroDRE";

// Financeiro operacional: contas a receber e a pagar (com extrato) e o DRE do período.
// As formas de pagamento são cadastradas no Administrativo; análises mais profundas ficam no Power BI.

const ABAS = [
  { id: "contas", label: "Contas a receber e pagar", icon: <I.calendar size={15} /> },
  { id: "dre", label: "DRE e lucratividade", icon: <I.chart size={15} /> },
];

export default function Financeiro() {
  const [aba, setAba] = useState("contas");
  return (
    <div className="screen-pad screen-anim">
      <div className="screen-header">
        <div>
          <div className="screen-eyebrow">03 · Financeiro</div>
          <div className="screen-title">{aba === "contas" ? "Contas a receber e a pagar" : "DRE e lucratividade"}</div>
        </div>
        <SegmentedNav items={ABAS} value={aba} onChange={setAba} />
      </div>
      {aba === "contas" ? <FinanceiroContas /> : <FinanceiroDRE />}
    </div>
  );
}
