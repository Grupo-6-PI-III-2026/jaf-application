import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, History, RotateCcw, Search, X } from "lucide-react";
import styles from "./HistoricoGastosModal.module.css";
import {
  historicoGastoService,
  type EditorHistorico,
  type EntradaHistorico,
  type ListaHistorico,
} from "../../Service/Gastos/historicoGastoService";
import { erroApi } from "../../Utils/financeiro";
import { agruparPorGasto, ehVersaoAtual, formatarQuando, formatarValorCampo, semAcento, textoVigencia } from "./historicoUtils";

interface HistoricoGastosModalProps {
  obraId: number;
  /** Quando informado, mostra só o histórico desse gasto. */
  gasto?: { id: number; descricao: string } | null;
  onClose: () => void;
  /**
   * Quando informado (usuário pode editar gastos), cada versão ganha o botão "Restaurar". Deve confirmar com o usuário,
   * restaurar e devolver true se o gasto foi restaurado (o modal então recarrega o histórico).
   */
  onRestaurar?: (entrada: EntradaHistorico) => Promise<boolean>;
}

const ROTULO_TIPO = { CRIACAO: "Criado", EDICAO: "Editado", RESTAURACAO: "Restaurado" } as const;

/** Histórico de edições dos gastos da obra: quem alterou, quando e o que mudou, separado por gasto. */
export default function HistoricoGastosModal({ obraId, gasto, onClose, onRestaurar }: HistoricoGastosModalProps) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [usuarioId, setUsuarioId] = useState("");
  const [buscaUsuario, setBuscaUsuario] = useState("");
  const [revisao, setRevisao] = useState(0);
  const [restaurando, setRestaurando] = useState<number | null>(null);
  const [editores, setEditores] = useState<EditorHistorico[]>([]);
  // O resultado guarda a consulta que o gerou: "carregando" é derivado, sem setState síncrono no efeito.
  const [resultado, setResultado] = useState<{ chave: string; lista: ListaHistorico | null; erro: string } | null>(null);
  const periodoInvalido = !!from && !!to && from > to;
  const chave = `${obraId}|${gasto?.id ?? ""}|${usuarioId}|${from}|${to}|${revisao}`;
  const carregando = !periodoInvalido && resultado?.chave !== chave;
  const lista = resultado?.lista ?? null;
  const erro = !periodoInvalido && resultado?.chave === chave ? resultado.erro : "";
  const dialogo = useRef<HTMLElement>(null);
  // O pai costuma passar onClose inline (nova função a cada render): o ref evita refazer o efeito e roubar o foco.
  const fechar = useRef(onClose);
  useEffect(() => { fechar.current = onClose; }, [onClose]);

  // Ao abrir, o foco entra no modal; ao fechar, volta para o botão que o abriu. Esc fecha.
  useEffect(() => {
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogo.current?.focus();
    const aoTeclar = (evento: KeyboardEvent) => { if (evento.key === "Escape") fechar.current(); };
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      anterior?.focus();
    };
  }, []);

  useEffect(() => {
    let ativo = true;
    historicoGastoService.editores(obraId).then((dados) => { if (ativo) setEditores(dados); }).catch(() => undefined);
    return () => { ativo = false; };
  }, [obraId]);

  useEffect(() => {
    if (periodoInvalido) return;
    let ativo = true;
    historicoGastoService
      .listar({
        obraId,
        gastoId: gasto?.id,
        usuarioId: usuarioId ? Number(usuarioId) : undefined,
        from: from || undefined,
        to: to || undefined,
      })
      .then((dados) => { if (ativo) setResultado({ chave, lista: dados, erro: "" }); })
      .catch((e) => { if (ativo) setResultado({ chave, lista: null, erro: erroApi(e, "Não foi possível carregar o histórico.") }); });
    return () => { ativo = false; };
  }, [chave, obraId, gasto?.id, usuarioId, from, to, periodoInvalido]);

  // A lupa filtra a lista de usuários do seletor; o usuário já escolhido nunca some das opções.
  const editoresVisiveis = useMemo(() => {
    const termo = semAcento(buscaUsuario.trim());
    return editores.filter((e) => !termo || semAcento(e.nome).includes(termo) || String(e.id) === usuarioId);
  }, [editores, buscaUsuario, usuarioId]);

  const grupos = useMemo(() => agruparPorGasto(lista?.itens ?? []), [lista]);
  const filtrando = !!from || !!to || !!usuarioId;

  async function restaurar(entrada: EntradaHistorico) {
    if (!onRestaurar || restaurando !== null) return;
    setRestaurando(entrada.id);
    try {
      if (await onRestaurar(entrada)) setRevisao((r) => r + 1);
    } finally {
      setRestaurando(null);
    }
  }

  function limparFiltros() {
    setFrom("");
    setTo("");
    setUsuarioId("");
    setBuscaUsuario("");
  }

  return (
    <div className={styles.fundo} role="presentation" onMouseDown={(evento) => {
      if (evento.target === evento.currentTarget) onClose();
    }}>
      <section ref={dialogo} tabIndex={-1} className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="titulo-historico-gastos">
        <header className={styles.cabecalho}>
          <div>
            <h2 id="titulo-historico-gastos">Histórico de edições</h2>
            <p>
              {gasto ? `Gasto: ${gasto.descricao}.` : "Todas as alterações feitas nos gastos desta obra."}
              {" "}Cada edição gera uma nova versão; nada é apagado.
            </p>
          </div>
          <button type="button" className={styles.fechar} onClick={onClose} aria-label="Fechar histórico">
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className={styles.filtros} role="group" aria-label="Filtros do histórico">
          <label>
            De
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            Até
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className={styles.filtroUsuario}>
            Editado por
            <span className={styles.usuarioControles}>
              <span className={styles.busca}>
                <Search size={15} aria-hidden="true" />
                <input
                  type="search"
                  placeholder="Pesquisar usuário"
                  aria-label="Pesquisar usuário"
                  value={buscaUsuario}
                  onChange={(e) => setBuscaUsuario(e.target.value)}
                />
              </span>
              <select aria-label="Usuário" value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
                <option value="">Todos os usuários</option>
                {editoresVisiveis.map((editor) => <option key={editor.id} value={editor.id}>{editor.nome}</option>)}
              </select>
            </span>
          </label>
          {filtrando && <button type="button" className={styles.limpar} onClick={limparFiltros}>Limpar filtros</button>}
        </div>
        {periodoInvalido && <p className={styles.erro} role="alert">A data inicial não pode ser posterior à data final.</p>}

        <div className={styles.corpo} aria-busy={carregando}>
          {erro && <p className={styles.erro} role="alert">{erro}</p>}
          {!erro && carregando && <p className={styles.vazio}>Carregando histórico...</p>}
          {!erro && !carregando && !periodoInvalido && grupos.length === 0 && (
            <p className={styles.vazio}>
              {filtrando ? "Nenhuma alteração encontrada com esses filtros." : "Ainda não há alterações registradas."}
            </p>
          )}
          {!erro && !carregando && !periodoInvalido && grupos.map((grupo) => (
            <article key={grupo.gastoId} className={styles.grupo} aria-label={`Histórico de ${grupo.descricao}`}>
              <h3 className={styles.grupoTitulo}>
                <History size={15} aria-hidden="true" />
                <span>{grupo.descricao}</span>
                <small>{grupo.entradas.length} {grupo.entradas.length === 1 ? "registro" : "registros"}</small>
              </h3>
              <ol className={styles.linhaTempo}>
                {grupo.entradas.map((entrada, indice) => {
                  const atual = ehVersaoAtual(entrada, indice, filtrando);
                  const vigencia = textoVigencia(entrada);
                  const quando = formatarQuando(entrada.criadoEm);
                  const rotuloRestaurar = entrada.versao ? `Restaurar versão ${entrada.versao}, de ${quando}` : `Restaurar versão de ${quando}`;
                  return (
                  <li key={entrada.id} className={`${styles.entrada} ${atual ? styles.entradaAtual : ""}`}>
                    <div className={styles.entradaTopo}>
                      {!!entrada.versao && <span className={styles.versao}>Versão {entrada.versao}</span>}
                      <span className={entrada.tipo === "CRIACAO" ? styles.etiquetaCriacao : entrada.tipo === "RESTAURACAO" ? styles.etiquetaRestauracao : styles.etiquetaEdicao}>
                        {ROTULO_TIPO[entrada.tipo]}
                      </span>
                      <strong>{entrada.usuarioNome}</strong>
                      <time dateTime={entrada.criadoEm}>{formatarQuando(entrada.criadoEm)}</time>
                    </div>
                    {atual
                      ? <p className={styles.vigencia}><span className={styles.etiquetaAtual}>Versão atual</span></p>
                      : vigencia && <p className={styles.vigencia}>{vigencia}</p>}
                    {entrada.restauradoDe && (
                      <p className={styles.origem}>
                        Voltou à {entrada.restauradoDe.versao ? `versão ${entrada.restauradoDe.versao}, ` : "versão "}
                        de {formatarQuando(entrada.restauradoDe.criadoEm)} ({entrada.restauradoDe.usuarioNome})
                      </p>
                    )}
                    {entrada.tipo === "CRIACAO" && entrada.alteracoes.length === 0 && (
                      <p className={styles.origem}>Gasto lançado. As versões seguintes mostram só o que mudou.</p>
                    )}
                    {entrada.alteracoes.length > 0 && (
                      <ul className={styles.alteracoes}>
                        {entrada.alteracoes.map((alteracao) => (
                          <li key={alteracao.campo}>
                            <span className={styles.campo}>{alteracao.rotulo}</span>
                            <span className={styles.antes}>{formatarValorCampo(alteracao.campo, alteracao.antes)}</span>
                            <ArrowRight size={13} aria-label="alterado para" />
                            <span className={styles.depois}>{formatarValorCampo(alteracao.campo, alteracao.depois)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {onRestaurar && !atual && (
                      <button
                        type="button"
                        className={styles.restaurar}
                        title="Voltar o gasto para como ele estava nesta versão. A volta vira uma nova versão; nada é apagado."
                        aria-label={rotuloRestaurar}
                        disabled={restaurando !== null}
                        aria-busy={restaurando === entrada.id}
                        onClick={() => void restaurar(entrada)}
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        {restaurando === entrada.id ? "Restaurando..." : entrada.versao ? `Voltar para a versão ${entrada.versao}` : "Restaurar esta versão"}
                      </button>
                    )}
                  </li>
                  );
                })}
              </ol>
            </article>
          ))}
          {!carregando && lista?.truncado && (
            <p className={styles.aviso}>Mostrando as 500 alterações mais recentes. Use os filtros de data ou usuário para ver as mais antigas.</p>
          )}
        </div>
      </section>
    </div>
  );
}
