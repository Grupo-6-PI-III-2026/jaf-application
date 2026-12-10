import { useState, type FormEvent } from "react";
import { ArrowRight, CalendarClock, History } from "lucide-react";
import styles from "./PainelObra.module.css";
import { moeda } from "./calculosPainel";
import type { EdicoesPainel as DadosEdicoes } from "../../Service/Obras/painelService";
import { historicoGastoService, type PeriodoEdicaoGastos } from "../../Service/Gastos/historicoGastoService";
import HistoricoGastosModal from "../../Components/HistoricoGastos/HistoricoGastosModal";
import { descreverPeriodo, formatarQuando } from "../../Components/HistoricoGastos/historicoUtils";
import { erroApi } from "../../Utils/financeiro";

interface Props {
  obraId: number;
  edicoes: DadosEdicoes;
  /** Completa frases como "Nenhum gasto {noPeriodo} foi editado". */
  noPeriodo: string;
  onVerEditados: () => void;
}

const vezes = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function efeitoNoTotal(diferenca: number): string {
  if (diferenca > 0) return `As edições aumentaram o total em ${moeda(diferenca)}.`;
  if (diferenca < 0) return `As edições reduziram o total em ${moeda(-diferenca)}.`;
  return "As edições não mudaram o total.";
}

/**
 * Edições nos gastos do período, para o fechamento: quantos gastos mudaram, o efeito no total, as últimas
 * alterações e o período em que a equipe pode editar. Informa sem exigir nada do administrador.
 */
export default function EdicoesPainel({ obraId, edicoes, noPeriodo, onVerEditados }: Props) {
  const [periodo, setPeriodo] = useState<PeriodoEdicaoGastos>(edicoes.periodoEdicao);
  const [editandoPeriodo, setEditandoPeriodo] = useState(false);
  const [inicio, setInicio] = useState(periodo.inicio ?? "");
  const [fim, setFim] = useState(periodo.fim ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  // undefined = fechado; null = todos os gastos da obra; objeto = um gasto.
  const [historico, setHistorico] = useState<{ id: number; descricao: string } | null | undefined>(undefined);

  const invertido = !!inicio && !!fim && inicio > fim;

  function abrirEditor() {
    setInicio(periodo.inicio ?? "");
    setFim(periodo.fim ?? "");
    setErro("");
    setEditandoPeriodo(true);
  }

  async function salvar(novoInicio: string | null, novoFim: string | null) {
    setSalvando(true);
    setErro("");
    try {
      setPeriodo(await historicoGastoService.definirPeriodoEdicao(obraId, novoInicio, novoFim));
      setEditandoPeriodo(false);
    } catch (e) {
      setErro(erroApi(e, "Não foi possível salvar o período de edição."));
    } finally {
      setSalvando(false);
    }
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (invertido) return;
    void salvar(inicio || null, fim || null);
  }

  return (
    <article className={styles.card} id="edicoes" aria-labelledby="titulo-edicoes">
      <div className={styles.cardTopo}>
        <div>
          <h2 id="titulo-edicoes" className={styles.titulo}>Edições nos gastos</h2>
          <p className={styles.nota}>Cada edição vira uma nova versão do gasto, com quem mudou, quando e o quê. Nada é apagado.</p>
        </div>
        <button type="button" className={styles.botaoSecundario} onClick={() => setHistorico(null)}>
          <History size={16} aria-hidden="true" /> Histórico completo
        </button>
      </div>

      <div className={styles.duasColunas}>
        <div className={styles.blocoEdicoes}>
          {edicoes.quantidade > 0 ? (
            <>
              <p className={`${styles.numero} ${styles.numeroMedio}`}>{vezes(edicoes.gastosEditados, "gasto editado", "gastos editados")}</p>
              <p className={styles.nota}>
                {vezes(edicoes.quantidade, "edição", "edições")} {noPeriodo}. {efeitoNoTotal(edicoes.diferencaValor)}
              </p>
              <button type="button" className={styles.linkAcao} onClick={onVerEditados}>
                Ver gastos editados <ArrowRight size={14} aria-hidden="true" />
              </button>
            </>
          ) : (
            <p className={styles.nota}>Nenhum gasto {noPeriodo} foi editado depois de lançado.</p>
          )}

          <div className={styles.periodoEdicao}>
            <h3 className={styles.rotulo}><CalendarClock size={14} aria-hidden="true" /> Período de edição</h3>
            {!editandoPeriodo ? (
              <>
                <p className={styles.nota}>
                  {periodo.definido
                    ? <>A equipe pode alterar gastos <strong>{descreverPeriodo(periodo)}</strong>. {periodo.aberto ? "Hoje está liberado." : "Hoje está fechado: só o administrador altera."}</>
                    : "Sem limite: quem tem permissão pode alterar gastos a qualquer momento."}
                </p>
                <button type="button" className={styles.linkAcao} onClick={abrirEditor}>
                  {periodo.definido ? "Alterar período" : "Definir período"}
                </button>
              </>
            ) : (
              <form className={styles.formPeriodo} onSubmit={enviar} aria-label="Período de edição dos gastos">
                <label>
                  Início
                  <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
                </label>
                <label>
                  Término
                  <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
                </label>
                <p className={styles.notaPequena}>
                  Fora do período, só o administrador altera ou exclui gastos; lançar gastos novos continua liberado.
                  Deixe uma data em branco para não limitar aquele lado.
                </p>
                {invertido && <p role="alert" className={styles.erroForm}>O início não pode ser depois do término.</p>}
                {erro && <p role="alert" className={styles.erroForm}>{erro}</p>}
                <div className={styles.acoesForm}>
                  <button type="submit" className={styles.botaoPrimario} disabled={salvando || invertido || (!inicio && !fim)}>
                    {salvando ? "Salvando..." : "Salvar período"}
                  </button>
                  {periodo.definido && (
                    <button type="button" className={styles.botaoSecundario} disabled={salvando} onClick={() => void salvar(null, null)}>
                      Remover limite
                    </button>
                  )}
                  <button type="button" className={styles.botaoSecundario} disabled={salvando} onClick={() => setEditandoPeriodo(false)}>
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        <div className={styles.blocoEdicoes}>
          <h3 className={styles.rotulo}>Últimas edições</h3>
          {edicoes.recentes.length ? (
            <ul className={styles.listaEdicoes}>
              {edicoes.recentes.map((edicao) => (
                <li key={edicao.id}>
                  <button
                    type="button"
                    className={styles.linhaEdicao}
                    onClick={() => setHistorico({ id: edicao.gastoId, descricao: edicao.gastoDescricao })}
                    aria-label={`${edicao.gastoDescricao}: versão ${edicao.versao}, ${edicao.campos.join(", ") || "sem mudança de campos"}, por ${edicao.usuarioNome} em ${formatarQuando(edicao.criadoEm)}. Ver histórico do gasto`}
                  >
                    <span className={styles.edicaoTitulo}>
                      <span className={styles.edicaoVersao}>v{edicao.versao}</span>
                      {edicao.gastoDescricao}
                    </span>
                    <span className={styles.edicaoDetalhe}>
                      {edicao.tipo === "RESTAURACAO" ? "Restaurado" : edicao.campos.join(", ")} · {edicao.usuarioNome} · {formatarQuando(edicao.criadoEm)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className={styles.nota}>Sem edições recentes.</p>}
        </div>
      </div>

      {historico !== undefined && (
        <HistoricoGastosModal obraId={obraId} gasto={historico} onClose={() => setHistorico(undefined)} />
      )}
    </article>
  );
}
