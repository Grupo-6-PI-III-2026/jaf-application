import styles from "./GestaoPresenca.module.css";

export type ModoPresenca = "obra" | "pessoa";

const MODOS: { valor: ModoPresenca; rotulo: string }[] = [
  { valor: "obra", rotulo: "Por obra" },
  { valor: "pessoa", rotulo: "Por pessoa" },
];

/** Alterna entre o controle por obra (equipe da obra) e por pessoa (onde cada um trabalhou no mês). */
export default function SeletorModoPresenca({ modo, onChange }: { modo: ModoPresenca; onChange: (modo: ModoPresenca) => void }) {
  return (
    <div className={styles.segmentos} role="group" aria-label="Modo de controle">
      {MODOS.map((opcao) => (
        <button
          key={opcao.valor}
          type="button"
          aria-pressed={modo === opcao.valor}
          className={modo === opcao.valor ? styles.segmentoAtivo : ""}
          onClick={() => onChange(opcao.valor)}
        >
          {opcao.rotulo}
        </button>
      ))}
    </div>
  );
}
