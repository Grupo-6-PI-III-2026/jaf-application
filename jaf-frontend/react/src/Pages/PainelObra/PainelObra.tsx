import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight, Download } from "lucide-react";
import styles from "./PainelObra.module.css";
import {
  colunasPorMes,
  comMaiuscula,
  intervaloDoPeriodo,
  mesCurto,
  mesVizinho,
  moeda,
  nomeCategoria,
  nomeMes,
  nomePagamento,
  percentual,
  situacaoReembolso,
  type SituacaoReembolso,
} from "./calculosPainel";
import { painelService, type PainelObra as DadosPainel } from "../../Service/Obras/painelService";
import ExportarGastosModal from "../../Components/ExportarGastos/ExportarGastosModal";
import EdicoesPainel from "./EdicoesPainel";
import { useAuthz } from "../../Hooks/useAuthz";
import { useDialogs } from "../../Components/Feedback/DialogContext";
import { erroApi } from "../../Utils/financeiro";
import { urlGastosFiltrados, type FiltroGastosUrl } from "../../Utils/filtrosGastosUrl";

const SITUACAO: Record<SituacaoReembolso, string> = { pago: "Pago", parcial: "Pago em parte", pendente: "A pagar" };
const lancamentos = (n: number) => `${n} ${n === 1 ? "lançamento" : "lançamentos"}`;

/** Abre a tabela de gastos filtrada; `oQue` completa a frase "mostrando ..." do aviso. */
type AbrirGastos = (filtro: FiltroGastosUrl, oQue: string) => void;

interface ItemBarra {
  chave: string;
  nome: string;
  valor: number;
  quantidade: number;
  /** Sem filtro (ex.: gasto sem categoria) a linha não é clicável. */
  filtro?: FiltroGastosUrl;
  oQue: string;
}

/** Barras horizontais simples: nome, barra e o valor escrito ao lado (sem precisar de legenda). */
function Barras({ itens, total, vazio, onAbrir }: { itens: ItemBarra[]; total: number; vazio: string; onAbrir: AbrirGastos }) {
  if (!itens.length) return <p className={styles.vazio}>{vazio}</p>;
  const maior = Math.max(...itens.map((i) => i.valor), 1);
  return (
    <ul className={styles.barras}>
      {itens.map((item) => {
        const conteudo = (
          <>
            <span className={styles.barraNome}>{item.nome}</span>
            <span className={styles.barraTrilho} aria-hidden="true">
              <span className={styles.barra} style={{ width: `${(item.valor / maior) * 100}%` }} />
            </span>
            <span className={styles.barraValor}>
              {moeda(item.valor)}
              <small>{percentual(total > 0 ? item.valor / total : 0)} · {lancamentos(item.quantidade)}</small>
            </span>
          </>
        );
        const filtro = item.filtro;
        return (
          <li key={item.chave}>
            {filtro ? (
              <button type="button" className={styles.barraLinha} onClick={() => onAbrir(filtro, item.oQue)}
                aria-label={`${item.nome}: ${moeda(item.valor)}. Ver esses gastos`}>
                {conteudo}
              </button>
            ) : <div className={styles.barraLinha}>{conteudo}</div>}
          </li>
        );
      })}
    </ul>
  );
}

/** Colunas por mês; meses sem gasto ficam desativados. */
function ColunasMes({ meses, selecionado, onAbrir }: {
  meses: { mes: string; valor: number }[]; selecionado: string | null; onAbrir: (mes: string) => void;
}) {
  const maior = Math.max(...meses.map((m) => m.valor), 1);
  return (
    <ul className={styles.colunas} aria-label="Gasto por mês">
      {meses.map((m, i) => {
        const ativo = m.mes === selecionado;
        const mostrarAno = i === 0 || m.mes.endsWith("-01");
        const vazio = m.valor <= 0;
        return (
          <li key={m.mes}>
            <button
              type="button"
              className={`${styles.coluna} ${ativo ? styles.colunaAtiva : ""}`}
              onClick={() => onAbrir(m.mes)}
              disabled={vazio}
              aria-label={vazio ? `${nomeMes(m.mes)}: sem gastos` : `${nomeMes(m.mes)}: ${moeda(m.valor)}. Ver esses gastos`}
              aria-current={ativo ? "true" : undefined}
              title={vazio ? `${comMaiuscula(nomeMes(m.mes))}: sem gastos` : `${comMaiuscula(nomeMes(m.mes))}: ${moeda(m.valor)}`}
            >
              <span className={styles.colunaValor}>{vazio ? "—" : moeda(m.valor).replace(",00", "")}</span>
              <span className={styles.colunaArea}>
                <span className={styles.colunaBarra} style={{ height: `${vazio ? 0 : Math.max(3, (m.valor / maior) * 100)}%` }} />
              </span>
              <span className={styles.colunaMes}>{mesCurto(m.mes)}{mostrarAno ? <small>{m.mes.slice(0, 4)}</small> : null}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Card de número; quando clicável, o botão no rodapé cobre o card inteiro. */
function CardNumero({ titulo, acao, onClick, children }: { titulo: string; acao?: string; onClick?: () => void; children: ReactNode }) {
  return (
    <article className={`${styles.card} ${onClick ? styles.cardClicavel : ""}`}>
      <h2 className={styles.rotulo}>{titulo}</h2>
      {children}
      {onClick && acao && (
        <button type="button" className={styles.cardAcao} onClick={onClick}>
          {acao} <ArrowRight size={14} aria-hidden="true" />
        </button>
      )}
    </article>
  );
}

export default function PainelObra() {
  const { id } = useParams<{ id: string }>();
  const obraId = Number(id);
  const [searchParams, setSearchParams] = useSearchParams();
  const periodoPedido = searchParams.get("periodo") || undefined;
  const navegar = useNavigate();
  const { confirm } = useDialogs();
  const { can } = useAuthz();
  const [exportando, setExportando] = useState(false);
  // Guarda a última resposta com a consulta que a gerou: enquanto chega outro mês, o anterior fica na tela.
  const consulta = `${obraId}|${periodoPedido ?? ""}`;
  const [resposta, setResposta] = useState<{ consulta: string; dados: DadosPainel | null; erro: string }>({ consulta: "", dados: null, erro: "" });

  useEffect(() => {
    if (!Number.isFinite(obraId)) return;
    const controle = new AbortController();
    painelService.buscar(obraId, periodoPedido, controle.signal)
      .then((dados) => setResposta({ consulta, dados, erro: "" }))
      .catch((e: unknown) => {
        if (!controle.signal.aborted) setResposta((r) => ({ consulta, dados: r.dados, erro: erroApi(e, "Não foi possível carregar o painel da obra.") }));
      });
    return () => controle.abort();
  }, [obraId, periodoPedido, consulta]);

  const carregando = resposta.consulta !== consulta;
  const dados = resposta.dados;
  const erro = carregando ? "" : resposta.erro;

  // Vindo do aviso da tabela ("Alterar período"): rola até o card de edições quando ele aparecer.
  const { hash } = useLocation();
  const temEdicoes = !!dados?.edicoes;
  useEffect(() => {
    if (hash === "#edicoes" && temEdicoes) document.getElementById("edicoes")?.scrollIntoView({ block: "start" });
  }, [hash, temEdicoes]);

  // O período fica na URL: voltar da tabela de gastos reabre o mesmo mês.
  const escolherPeriodo = (periodo: string) => setSearchParams({ periodo }, { replace: true });

  const abrirGastos: AbrirGastos = async (filtro, oQue) => {
    const ok = await confirm(
      `Você vai sair do painel e abrir a tabela de gastos mostrando ${oQue}. Deseja continuar?`,
      "Ver na tabela de gastos",
    );
    if (ok) navegar(urlGastosFiltrados(obraId, filtro));
  };

  if (erro) {
    return (
      <section className={styles.pagina} aria-label="Painel da obra">
        <div className={styles.card}>
          <p role="alert" className={styles.vazio}>{erro}</p>
          {periodoPedido && (
            <button type="button" className={`${styles.botaoSecundario} ${styles.centro}`} onClick={() => setSearchParams({}, { replace: true })}>
              Abrir o mês mais recente
            </button>
          )}
        </div>
      </section>
    );
  }
  if (!dados) return <section className={styles.pagina}><p role="status" className={styles.vazio}>Carregando painel...</p></section>;

  const periodo = dados.periodo;
  const datas = intervaloDoPeriodo(periodo);
  const noPeriodo = periodo ? `em ${nomeMes(periodo)}` : "em toda a obra";
  const anterior = mesVizinho(dados.meses, periodo, "anterior");
  const seguinte = mesVizinho(dados.meses, periodo, "seguinte");
  const opcoesMes = periodo && !dados.meses.includes(periodo) ? [periodo, ...dados.meses] : dados.meses;
  const faltaReembolsar = dados.reembolsos.reduce((soma, r) => soma + r.falta, 0);
  const pessoasAReceber = dados.reembolsos.filter((r) => r.falta > 0).length;
  const orc = dados.orcamento ? { ...dados.orcamento, restante: dados.orcamento.valor - dados.orcamento.usado } : null;
  const semGastos = dados.meses.length === 0;

  return (
    <section className={styles.pagina} aria-label="Painel da obra" aria-busy={carregando}>
      <header className={styles.cabecalho}>
        <div>
          <h1>{dados.obraTitulo}</h1>
          <p>Resumo dos gastos para o fechamento do mês. Clique em um número, barra ou linha para ver os gastos na tabela.</p>
        </div>
        <div className={styles.acoes}>
          {can("GERAR_RELATORIO") && !semGastos && (
            <button type="button" className={styles.botaoSecundario} onClick={() => setExportando(true)}>
              <Download size={16} /> Exportar planilha
            </button>
          )}
          <Link to={`/obras/detalhamento/${dados.obraId}`} className={styles.botaoSecundario}>Ver gastos <ArrowRight size={16} /></Link>
        </div>
      </header>

      {semGastos ? (
        <div className={styles.card}><p className={styles.vazio}>Esta obra ainda não tem gastos lançados.</p></div>
      ) : (
        <>
          <div className={`${styles.seletorMes} ${carregando ? styles.atualizando : ""}`}>
            <button type="button" onClick={() => anterior && escolherPeriodo(anterior)} disabled={!anterior} aria-label="Mês anterior com gastos">
              <ChevronLeft size={18} />
            </button>
            <label>
              <span className={styles.ocultoVisualmente}>Período</span>
              <select value={periodo ?? "obra"} onChange={(e) => escolherPeriodo(e.target.value)}>
                {opcoesMes.map((m) => <option key={m} value={m}>{comMaiuscula(nomeMes(m))}</option>)}
                <option value="obra">Toda a obra</option>
              </select>
            </label>
            <button type="button" onClick={() => seguinte && escolherPeriodo(seguinte)} disabled={!seguinte} aria-label="Próximo mês com gastos">
              <ChevronRight size={18} />
            </button>
          </div>

          <div className={`${styles.conteudo} ${carregando ? styles.atualizando : ""}`}>
            <div className={styles.numeros}>
              <CardNumero
                titulo={periodo ? `Gasto em ${nomeMes(periodo)}` : "Gasto na obra toda"}
                acao="Ver esses gastos"
                onClick={dados.quantidade ? () => abrirGastos(datas, `todos os gastos ${noPeriodo}`) : undefined}
              >
                <p className={styles.numero}>{moeda(dados.total)}</p>
                <p className={styles.nota}>{lancamentos(dados.quantidade)}</p>
              </CardNumero>
              <CardNumero
                titulo="Falta reembolsar"
                acao="Ver reembolsos"
                onClick={dados.reembolsos.length ? () => abrirGastos({ ...datas, metodo: "REEMBOLSO" }, `os reembolsos ${noPeriodo}`) : undefined}
              >
                <p className={styles.numero}>{moeda(faltaReembolsar)}</p>
                <p className={styles.nota}>
                  {pessoasAReceber
                    ? `${pessoasAReceber} ${pessoasAReceber === 1 ? "funcionário tem" : "funcionários têm"} valor a receber`
                    : "Nenhum reembolso pendente"}
                </p>
              </CardNumero>
              <CardNumero
                titulo="Orçamento da obra"
                acao="Ver gastos da obra"
                onClick={orc ? () => abrirGastos({ ate: datas.ate }, periodo ? `os gastos da obra até ${nomeMes(periodo)}` : "todos os gastos da obra") : undefined}
              >
                {orc ? (
                  <>
                    <p className={`${styles.numero} ${orc.restante < 0 ? styles.numeroAlerta : ""}`}>
                      {orc.restante < 0 ? `Passou ${moeda(-orc.restante)}` : `Sobram ${moeda(orc.restante)}`}
                    </p>
                    <div className={styles.trilhoFino} aria-hidden="true">
                      <div className={`${styles.preenchidoFino} ${orc.usado > orc.valor ? styles.preenchidoAlerta : ""}`}
                        style={{ width: `${Math.min(1, orc.usado / orc.valor) * 100}%` }} />
                    </div>
                    <p className={styles.nota}>
                      Usado {moeda(orc.usado)} de {moeda(orc.valor)} ({percentual(orc.usado / orc.valor)}){periodo ? ` até ${nomeMes(periodo)}` : ""}
                    </p>
                  </>
                ) : <p className={styles.nota}>Orçamento não cadastrado.</p>}
              </CardNumero>
            </div>

            <div className={styles.duasColunas}>
              <article className={styles.card}>
                <h2 className={styles.titulo}>Por forma de pagamento</h2>
                <Barras
                  total={dados.total}
                  vazio={`Nenhum gasto ${noPeriodo}.`}
                  onAbrir={abrirGastos}
                  itens={dados.porPagamento.map((f) => ({
                    chave: f.chave ?? "-", nome: nomePagamento(f.chave), valor: f.valor, quantidade: f.quantidade,
                    filtro: f.chave ? { ...datas, metodo: f.chave } : undefined,
                    oQue: `os gastos pagos com "${nomePagamento(f.chave)}" ${noPeriodo}`,
                  }))}
                />
              </article>
              <article className={styles.card}>
                <h2 className={styles.titulo}>Por categoria</h2>
                <Barras
                  total={dados.total}
                  vazio={`Nenhum gasto ${noPeriodo}.`}
                  onAbrir={abrirGastos}
                  itens={dados.porCategoria.map((f) => ({
                    chave: f.chave ?? "-", nome: nomeCategoria(f.chave), valor: f.valor, quantidade: f.quantidade,
                    filtro: f.chave ? { ...datas, categoria: f.chave } : undefined,
                    oQue: `os gastos da categoria "${nomeCategoria(f.chave)}" ${noPeriodo}`,
                  }))}
                />
              </article>
            </div>

            <div className={styles.duasColunas}>
              <article className={styles.card}>
                <h2 className={styles.titulo}>Reembolsos por funcionário</h2>
                <p className={styles.nota}>Gastos que o funcionário pagou do próprio bolso {noPeriodo}.</p>
                {dados.reembolsos.length ? (
                  <table className={styles.tabela}>
                    <thead>
                      <tr><th>Funcionário</th><th className={styles.direita}>Valor</th><th className={styles.direita}>Já pago</th><th className={styles.direita}>Falta</th><th>Situação</th></tr>
                    </thead>
                    <tbody>
                      {dados.reembolsos.map((r) => {
                        const situacao = situacaoReembolso(r);
                        const abrir = () => abrirGastos({ ...datas, metodo: "REEMBOLSO", funcionario: r.funcionarioId }, `os reembolsos de ${r.nome} ${noPeriodo}`);
                        return (
                          // A linha inteira responde ao clique; o botão no nome atende teclado e leitor de tela.
                          <tr key={r.funcionarioId} className={styles.linhaClicavel} onClick={abrir}>
                            <td>
                              <button type="button" className={styles.linkLinha} aria-label={`Ver os reembolsos de ${r.nome}`}
                                onClick={(e) => { e.stopPropagation(); abrir(); }}>
                                {r.nome}
                              </button>
                            </td>
                            <td className={styles.direita}>{moeda(r.valor)}</td>
                            <td className={styles.direita}>{moeda(r.pago)}</td>
                            <td className={`${styles.direita} ${styles.forte}`}>{moeda(r.falta)}</td>
                            <td><span className={`${styles.situacao} ${styles[`situacao_${situacao}`]}`}>{SITUACAO[situacao]}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : <p className={styles.vazio}>Nenhum reembolso {noPeriodo}.</p>}
              </article>
              <article className={styles.card}>
                <h2 className={styles.titulo}>Gastos por funcionário</h2>
                <p className={styles.nota}>Quem lançou cada gasto, somando todas as formas de pagamento.</p>
                <Barras
                  total={dados.total}
                  vazio={`Nenhum gasto ${noPeriodo}.`}
                  onAbrir={abrirGastos}
                  itens={dados.porFuncionario.map((f) => ({
                    chave: String(f.funcionarioId), nome: f.nome, valor: f.valor, quantidade: f.quantidade,
                    filtro: { ...datas, funcionario: f.funcionarioId },
                    oQue: `os gastos lançados por ${f.nome} ${noPeriodo}`,
                  }))}
                />
              </article>
            </div>

            {dados.edicoes && (
              <EdicoesPainel
                key={`${dados.obraId}|${periodo ?? "obra"}`}
                obraId={dados.obraId}
                edicoes={dados.edicoes}
                noPeriodo={periodo ? `de ${nomeMes(periodo)}` : "da obra"}
                onVerEditados={() => abrirGastos({ ...datas, editados: true }, `os gastos editados ${noPeriodo}`)}
              />
            )}

            <article className={styles.card}>
              <h2 className={styles.titulo}>Gasto por mês</h2>
              <p className={styles.nota}>Clique em um mês para ver os gastos dele. Meses sem gasto ficam apagados.</p>
              <ColunasMes
                meses={colunasPorMes(dados.totaisPorMes, periodo)}
                selecionado={periodo}
                onAbrir={(mes) => abrirGastos(intervaloDoPeriodo(mes), `todos os gastos de ${nomeMes(mes)}`)}
              />
            </article>
          </div>
        </>
      )}

      {exportando && (
        <ExportarGastosModal
          obraId={dados.obraId}
          periodoInicial={{ from: datas.de ?? "", to: datas.ate ?? "" }}
          onClose={() => setExportando(false)}
        />
      )}
    </section>
  );
}
