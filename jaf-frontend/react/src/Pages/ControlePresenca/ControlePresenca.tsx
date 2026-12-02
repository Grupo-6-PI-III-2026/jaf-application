import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, LayoutGrid, X } from "lucide-react";
import styles from "./ControlePresenca.module.css";
import { useHoje } from "../../Hooks/useHoje";
import { useAuthz } from "../../Hooks/useAuthz";
import RegistroDiario from "./RegistroDiario";
import { useResumoPresenca } from "./useResumoPresenca";
import { formatarDataLonga, isoValido, permissoesPresenca, somarDias } from "./presencaUtils";

type ControlePresencaProps = {
  aberto: boolean;
  onFechar: () => void;
  obraId?: number;
  obraTitulo?: string;
  /** Data inicial (padrão: hoje). */
  data?: string;
};

/** Registro rápido do dia a partir da página da obra. Cada marcação é salva na hora, como na página de Presenças. */
export default function ControlePresenca({ aberto, onFechar, obraId, obraTitulo = "Obra", data }: ControlePresencaProps) {
  const hoje = useHoje();
  const { can } = useAuthz();
  const [dia, setDia] = useState(data && isoValido(data) ? data : hoje);
  const permissoes = permissoesPresenca(can);
  const { resumo, carregando, erro, recarregar, registrar, limpar } = useResumoPresenca(aberto ? obraId : null, dia, dia);

  useEffect(() => {
    if (!aberto) return;
    const fecharComEsc = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") onFechar();
    };
    document.addEventListener("keydown", fecharComEsc);
    return () => document.removeEventListener("keydown", fecharComEsc);
  }, [aberto, onFechar]);

  if (!aberto) return null;

  return (
    <div className={styles.overlay} onClick={onFechar}>
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-controle-presenca"
        onClick={(evento) => evento.stopPropagation()}
      >
        <header className={styles.header}>
          <button type="button" onClick={onFechar} className={styles.botaoFechar} aria-label="Fechar controle de presença">
            <X size={20} />
          </button>

          <h2 id="titulo-controle-presenca" className={styles.titulo}>Controle de presença</h2>
          <p className={styles.subtitulo}>{obraTitulo}</p>

          <div className={styles.navegacao}>
            <button type="button" className={styles.seta} onClick={() => setDia(somarDias(dia, -1))} aria-label="Dia anterior">
              <ChevronLeft size={18} />
            </button>
            <label className={styles.rotuloData}>
              <strong>{formatarDataLonga(dia)}</strong>
              <input
                type="date"
                value={dia}
                max={hoje}
                aria-label="Data do registro"
                onChange={(e) => isoValido(e.target.value) && setDia(e.target.value)}
                onClick={(e) => e.currentTarget.showPicker?.()}
              />
            </label>
            <button
              type="button"
              className={styles.seta}
              onClick={() => setDia(somarDias(dia, 1))}
              disabled={dia >= hoje}
              aria-label="Próximo dia"
            >
              <ChevronRight size={18} />
            </button>
            {dia !== hoje && (
              <button type="button" className={styles.botaoHoje} onClick={() => setDia(hoje)}>
                Hoje
              </button>
            )}
          </div>
        </header>

        <div className={styles.corpo}>
          {erro ? (
            <div role="alert" className={styles.estado}>
              {erro}{" "}
              <button type="button" className={styles.linkBotao} onClick={recarregar}>Tentar novamente</button>
            </div>
          ) : carregando || !resumo ? (
            <div className={styles.estado}>Carregando...</div>
          ) : (
            <RegistroDiario
              colaboradores={resumo.colaboradores}
              data={dia}
              hoje={resumo.hoje}
              permissoes={permissoes}
              onRegistrar={registrar}
              onLimpar={limpar}
              mensagemVazio={
                <>
                  Ninguém alocado nesta obra nesta data.{" "}
                  {obraId && <Link to={`/obras/${obraId}/alocacoes`}>Gerenciar alocações</Link>}
                </>
              }
              mostrarResumo
            />
          )}
        </div>

        <footer className={styles.rodape}>
          <Link
            className={styles.linkQuadro}
            to={`/presencas?obra=${obraId ?? ""}&visao=semana&data=${dia}`}
          >
            <LayoutGrid size={16} /> Ver semana, mês e histórico
          </Link>
          <button type="button" className={styles.botaoConcluir} onClick={onFechar}>
            Concluir
          </button>
        </footer>
      </section>
    </div>
  );
}
