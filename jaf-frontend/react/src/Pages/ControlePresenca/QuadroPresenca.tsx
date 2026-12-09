import { useEffect, useRef, useState } from "react";
import { Check, Eraser, X } from "lucide-react";
import styles from "./QuadroPresenca.module.css";
import type { ColaboradorPresenca, DiaPresenca, RegistroPresenca, StatusDia } from "../../Service/Presencas/presencaService";
import { cargoLabel } from "../../Constants/cargos";
import {
  ROTULO_STATUS,
  acoesDoDia,
  diaSemanaCurto,
  ehFimDeSemana,
  formatarDataLonga,
  formatarFrequencia,
  iniciais,
  plural,
  totalizar,
  type PermissoesPresenca,
} from "./presencaUtils";

type Props = {
  colaboradores: ColaboradorPresenca[];
  hoje: string;
  permissoes: PermissoesPresenca;
  onRegistrar: (registros: RegistroPresenca[]) => void;
  onLimpar: (presencaId: number) => void;
  onAbrirDia: (data: string) => void;
};

type Menu = { funcionarioId: number; nome: string; dia: DiaPresenca; x: number; y: number };

// Só o que pede atenção vira bloco (presença, falta, pendência); o resto fica discreto para o mês caber na tela.
const CLASSE_STATUS: Record<StatusDia, string> = {
  PRESENTE: styles.presente,
  AUSENTE: styles.falta,
  PENDENTE: styles.pendente,
  FIM_DE_SEMANA: styles.livre,
  NAO_ALOCADO: styles.naoAlocado,
  FUTURO: styles.livre,
  OUTRA_OBRA: styles.naoAlocado,
  FOLGA: styles.naoAlocado,
  ATESTADO: styles.naoAlocado,
};

const CONTEUDO: Partial<Record<StatusDia, string>> = { PRESENTE: "P", AUSENTE: "F", NAO_ALOCADO: "–", OUTRA_OBRA: "O", FOLGA: "Fo", ATESTADO: "At" };
const LARGURA_MENU = 180;
// Com 31 dias: 200 + 3×48 + 31×22 ≈ 1030px, o mês inteiro cabe na tela a partir de ~1400px de janela.
const LARGURA_NOME = 200;
const LARGURA_TOTAL = 48;
const LARGURA_MINIMA_DIA = { compacto: 22, normal: 52 };

export function LegendaPresenca() {
  return (
    <ul className={styles.legenda} aria-label="Legenda">
      <li><span className={`${styles.amostra} ${styles.presente}`}>P</span>Presente</li>
      <li><span className={`${styles.amostra} ${styles.falta}`}>F</span>Falta</li>
      <li><span className={`${styles.amostra} ${styles.pendente}`} />Pendente (dia útil sem registro)</li>
      <li><span className={`${styles.amostra} ${styles.amostraFds}`} />Fim de semana</li>
      <li><span className={`${styles.amostra} ${styles.naoAlocado}`}>–</span>Fora da alocação</li>
    </ul>
  );
}

export default function QuadroPresenca({ colaboradores, hoje, permissoes, onRegistrar, onLimpar, onAbrirDia }: Props) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const datas = colaboradores[0]?.dias.map((dia) => dia.data) ?? [];
  const compacto = datas.length > 14;
  const larguraMinima =
    LARGURA_NOME + 3 * LARGURA_TOTAL + datas.length * (compacto ? LARGURA_MINIMA_DIA.compacto : LARGURA_MINIMA_DIA.normal);

  useEffect(() => {
    if (!menu) return;
    const fecharFora = (evento: MouseEvent) => {
      if (!menuRef.current?.contains(evento.target as Node)) setMenu(null);
    };
    const fecharTecla = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return;
      setMenu(null);
      document.querySelector<HTMLButtonElement>(`[data-celula="${menu.funcionarioId}-${menu.dia.data}"]`)?.focus();
    };
    const fechar = () => setMenu(null);
    document.addEventListener("mousedown", fecharFora);
    document.addEventListener("keydown", fecharTecla);
    window.addEventListener("scroll", fechar, true);
    window.addEventListener("resize", fechar);
    menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("mousedown", fecharFora);
      document.removeEventListener("keydown", fecharTecla);
      window.removeEventListener("scroll", fechar, true);
      window.removeEventListener("resize", fechar);
    };
  }, [menu]);

  function abrirMenu(colaborador: ColaboradorPresenca, dia: DiaPresenca, alvo: HTMLElement) {
    const caixa = alvo.getBoundingClientRect();
    const x = Math.min(Math.max(8, caixa.left + caixa.width / 2 - LARGURA_MENU / 2), window.innerWidth - LARGURA_MENU - 8);
    const abaixo = caixa.bottom + 6;
    const y = abaixo + 150 > window.innerHeight ? Math.max(8, caixa.top - 156) : abaixo;
    setMenu({ funcionarioId: colaborador.funcionarioId, nome: colaborador.funcionarioNome, dia, x, y });
  }

  function escolher(presente: boolean | null) {
    if (!menu) return;
    const { funcionarioId, dia } = menu;
    setMenu(null);
    if (presente === null) {
      if (dia.presencaId !== null) onLimpar(dia.presencaId);
      return;
    }
    if ((presente ? "PRESENTE" : "AUSENTE") !== dia.status) onRegistrar([{ data: dia.data, funcionarioId, presente }]);
  }

  const classeColuna = (data: string) =>
    [styles.colDia, data === hoje ? styles.hoje : ehFimDeSemana(data) ? styles.fds : ""].filter(Boolean).join(" ");
  const presentesPorDia = datas.map(
    (_, indice) => colaboradores.filter((c) => c.dias[indice]?.status === "PRESENTE").length,
  );
  const acoesMenu = menu ? acoesDoDia(menu.dia, permissoes) : null;

  return (
    <div className={styles.scroll}>
      <table className={`${styles.quadro} ${compacto ? styles.compacto : ""}`} style={{ minWidth: larguraMinima }}>
        <colgroup>
          <col style={{ width: LARGURA_NOME }} />
          {datas.map((data) => <col key={data} />)}
          <col style={{ width: LARGURA_TOTAL }} />
          <col style={{ width: LARGURA_TOTAL }} />
          <col style={{ width: LARGURA_TOTAL }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={styles.colPessoa}>Colaborador</th>
            {datas.map((data) => (
              <th key={data} scope="col" className={classeColuna(data)}>
                <button type="button" onClick={() => onAbrirDia(data)} title={`Abrir a chamada de ${formatarDataLonga(data)}`}>
                  <span>{diaSemanaCurto(data).slice(0, compacto ? 1 : 3)}</span>
                  <strong>{Number(data.slice(8))}</strong>
                </button>
              </th>
            ))}
            <th scope="col" className={`${styles.colTotal} ${styles.inicioTotais}`} title="Dias com presença">Pres.</th>
            <th scope="col" className={styles.colTotal} title="Faltas">Faltas</th>
            <th scope="col" className={styles.colTotal} title="Presenças ÷ dias registrados">Freq.</th>
          </tr>
        </thead>
        <tbody>
          {colaboradores.map((colaborador) => {
            const totais = totalizar(colaborador.dias);
            return (
              <tr key={colaborador.funcionarioId}>
                <th scope="row" className={styles.colPessoa}>
                  <div className={styles.pessoa}>
                    <span className={styles.avatar} aria-hidden="true">{iniciais(colaborador.funcionarioNome)}</span>
                    <div>
                      <strong>{colaborador.funcionarioNome}</strong>
                      <small>
                        {cargoLabel(colaborador.funcionarioCargo)}
                        {totais.pendentes > 0 && (
                          <span className={styles.badgePendente}>{plural(totais.pendentes, "pendente", "pendentes")}</span>
                        )}
                      </small>
                    </div>
                  </div>
                </th>
                {colaborador.dias.map((dia) => {
                  const acoes = acoesDoDia(dia, permissoes);
                  const rotulo = `${colaborador.funcionarioNome}, ${formatarDataLonga(dia.data)}: ${ROTULO_STATUS[dia.status]}`;
                  return (
                    <td key={dia.data} className={classeColuna(dia.data)}>
                      <button
                        type="button"
                        data-celula={`${colaborador.funcionarioId}-${dia.data}`}
                        className={`${styles.celula} ${CLASSE_STATUS[dia.status]}`}
                        disabled={!acoes.marcar && !acoes.limpar}
                        aria-label={rotulo}
                        aria-haspopup="menu"
                        aria-expanded={menu?.funcionarioId === colaborador.funcionarioId && menu.dia.data === dia.data}
                        title={rotulo}
                        onClick={(evento) => abrirMenu(colaborador, dia, evento.currentTarget)}
                      >
                        {CONTEUDO[dia.status] ?? ""}
                      </button>
                    </td>
                  );
                })}
                <td className={`${styles.colTotal} ${styles.inicioTotais}`}>{totais.presencas}</td>
                <td className={`${styles.colTotal} ${totais.faltas ? styles.numFalta : ""}`}>{totais.faltas}</td>
                <td className={`${styles.colTotal} ${styles.frequencia}`}>{formatarFrequencia(totais.frequencia)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className={styles.colPessoa}>Presentes no dia</th>
            {presentesPorDia.map((total, indice) => (
              <td key={datas[indice]} className={classeColuna(datas[indice])}>{total || ""}</td>
            ))}
            <td className={`${styles.colTotal} ${styles.inicioTotais}`} />
            <td className={styles.colTotal} />
            <td className={styles.colTotal} />
          </tr>
        </tfoot>
      </table>

      {menu && acoesMenu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`${menu.nome}, ${formatarDataLonga(menu.dia.data)}`}
          className={styles.menu}
          style={{ left: menu.x, top: menu.y, width: LARGURA_MENU }}
        >
          <p className={styles.menuTitulo}>
            {menu.nome}
            <small>{formatarDataLonga(menu.dia.data)}</small>
          </p>
          <button type="button" role="menuitem" disabled={!acoesMenu.marcar} onClick={() => escolher(true)}>
            <Check size={15} className={styles.iconePresente} /> Presente
          </button>
          <button type="button" role="menuitem" disabled={!acoesMenu.marcar} onClick={() => escolher(false)}>
            <X size={15} className={styles.iconeFalta} /> Falta
          </button>
          {acoesMenu.limpar && (
            <button type="button" role="menuitem" onClick={() => escolher(null)}>
              <Eraser size={15} /> Limpar registro
            </button>
          )}
        </div>
      )}
    </div>
  );
}
