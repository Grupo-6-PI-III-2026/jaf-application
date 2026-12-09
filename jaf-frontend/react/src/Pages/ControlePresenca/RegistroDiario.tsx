import type { ReactNode } from "react";
import { Check, CheckCheck, Eraser, Info, X } from "lucide-react";
import styles from "./RegistroDiario.module.css";
import type { ColaboradorPresenca, RegistroPresenca } from "../../Service/Presencas/presencaService";
import { cargoLabel } from "../../Constants/cargos";
import {
  acoesDoDia,
  ehFimDeSemana,
  iniciais,
  plural,
  registravel,
  ROTULO_STATUS,
  temRegistro,
  totalizarEquipe,
  type PermissoesPresenca,
} from "./presencaUtils";

type Props = {
  colaboradores: ColaboradorPresenca[];
  data: string;
  hoje: string;
  permissoes: PermissoesPresenca;
  onRegistrar: (registros: RegistroPresenca[]) => void;
  onLimpar: (presencaId: number) => void;
  mensagemVazio: ReactNode;
  /** Mostra a contagem do dia acima da lista (o modal usa; a página já tem os cartões). */
  mostrarResumo?: boolean;
};

/**
 * Chamada do dia "por exceção", como em sistemas de chamada e ponto: marca-se só quem faltou
 * e os demais são confirmados como presentes de uma vez. Cada marcação também pode ser feita pessoa a pessoa.
 */
export default function RegistroDiario({
  colaboradores,
  data,
  hoje,
  permissoes,
  onRegistrar,
  onLimpar,
  mensagemVazio,
  mostrarResumo = false,
}: Props) {
  const linhas = colaboradores.flatMap((colaborador) => {
    const dia = colaborador.dias.find((d) => d.data === data);
    return dia ? [{ colaborador, dia }] : [];
  });
  const restantes = linhas.filter(({ dia }) => registravel(dia.status) && !temRegistro(dia.status));
  const futuro = data > hoje;
  const totais = totalizarEquipe(colaboradores);
  const chamadaRapida = permissoes.registrar && restantes.length > 0;

  const confirmarRestantes = () =>
    onRegistrar(restantes.map(({ colaborador }) => ({ data, funcionarioId: colaborador.funcionarioId, presente: true })));

  return (
    <div className={styles.registro}>
      {futuro ? (
        <p className={styles.aviso} role="status">
          <Info size={16} /> Datas futuras não podem ser registradas.
        </p>
      ) : ehFimDeSemana(data) ? (
        <p className={styles.aviso} role="status">
          <Info size={16} /> Fim de semana: quem não tiver registro não conta como pendência. Registre apenas quem trabalhou.
        </p>
      ) : null}

      {linhas.length > 0 && (mostrarResumo || chamadaRapida) && (
        <div className={styles.barra}>
          <div className={styles.textosBarra}>
            {mostrarResumo && (
              <p className={styles.resumo}>
                {plural(totais.presencas, "presente", "presentes")} · {plural(totais.faltas, "falta", "faltas")} ·{" "}
                {plural(totais.pendentes, "pendente", "pendentes")}
              </p>
            )}
            {chamadaRapida && (
              <p className={styles.dica}>
                <strong>Chamada rápida:</strong> marque só quem faltou e confirme os demais de uma vez.
              </p>
            )}
          </div>
          {chamadaRapida && (
            <button type="button" className={styles.botaoMassa} onClick={confirmarRestantes}>
              <CheckCheck size={16} />
              {restantes.length === 1 ? "Confirmar 1 como presente" : `Confirmar ${restantes.length} como presentes`}
            </button>
          )}
        </div>
      )}

      {linhas.length === 0 ? (
        <div className={styles.vazio}>{mensagemVazio}</div>
      ) : (
        <ul className={styles.lista}>
          {linhas.map(({ colaborador, dia }) => {
            const acoes = acoesDoDia(dia, permissoes);
            const nome = colaborador.funcionarioNome;
            const marcar = (presente: boolean) => {
              if ((presente ? "PRESENTE" : "AUSENTE") === dia.status) return;
              onRegistrar([{ data, funcionarioId: colaborador.funcionarioId, presente }]);
            };

            return (
              <li key={colaborador.funcionarioId} className={styles.linha}>
                <div className={styles.pessoa}>
                  <span className={styles.avatar} aria-hidden="true">{iniciais(nome)}</span>
                  <div>
                    <strong>{nome}</strong>
                    <small>{cargoLabel(colaborador.funcionarioCargo)}</small>
                  </div>
                </div>

                <span className={styles.situacao}>
                  {dia.status === "PENDENTE" && <span className={styles.tagPendente}>Pendente</span>}
                  {dia.status === "NAO_ALOCADO" && <span className={styles.tagNeutra}>Não alocado nesta data</span>}
                  {(dia.status === "OUTRA_OBRA" || dia.status === "FOLGA" || dia.status === "ATESTADO") && (
                    <span className={styles.tagNeutra}>{ROTULO_STATUS[dia.status]} (use “Por pessoa” para alterar)</span>
                  )}
                </span>

                <div className={styles.escolha} role="group" aria-label={`Presença de ${nome}`}>
                  <button
                    type="button"
                    aria-pressed={dia.status === "PRESENTE"}
                    className={dia.status === "PRESENTE" ? styles.ativoPresente : ""}
                    disabled={!acoes.marcar}
                    onClick={() => marcar(true)}
                  >
                    <Check size={16} /> Presente
                  </button>
                  <button
                    type="button"
                    aria-pressed={dia.status === "AUSENTE"}
                    className={dia.status === "AUSENTE" ? styles.ativoFalta : ""}
                    disabled={!acoes.marcar}
                    onClick={() => marcar(false)}
                  >
                    <X size={16} /> Falta
                  </button>
                </div>

                {acoes.limpar && dia.presencaId !== null ? (
                  <button
                    type="button"
                    className={styles.limpar}
                    onClick={() => onLimpar(dia.presencaId as number)}
                    aria-label={`Limpar registro de ${nome}`}
                    title="Limpar registro"
                  >
                    <Eraser size={16} />
                  </button>
                ) : (
                  <span className={styles.limparEspaco} aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
