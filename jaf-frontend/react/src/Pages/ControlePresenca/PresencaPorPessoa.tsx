import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarCheck, ChevronLeft, ChevronRight, CircleAlert, Coffee, Search, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import styles from "./GestaoPresenca.module.css";
import tabela from "./PresencaPorPessoa.module.css";
import {
  presencaPessoaService,
  type DiaPessoa,
  type PessoaDisponivel,
  type ResumoPessoa,
} from "../../Service/Presencas/presencaService";
import { useHoje } from "../../Hooks/useHoje";
import { useAuthz } from "../../Hooks/useAuthz";
import { cargoLabel } from "../../Constants/cargos";
import { erroApi } from "../../Utils/financeiro";
import SeletorModoPresenca, { type ModoPresenca } from "./SeletorModoPresenca";
import {
  deslocar,
  diaSemanaCurto,
  ehFimDeSemana,
  formatarData,
  intervaloDaVisao,
  isoValido,
  mesesDisponiveis,
  permissoesPresenca,
  rotuloIntervalo,
} from "./presencaUtils";
import {
  ROTULO_TIPO_PESSOA,
  obrasNaData,
  podeAlterarDia,
  registroDaEscolha,
  textoDiarias,
  valorDoDia,
} from "./presencaPessoaUtils";

type Resultado = { base: string; resumo: ResumoPessoa | null; erro: string };

/**
 * Controle de presença por pessoa, como a planilha de ponto: escolhe-se o colaborador e o mês e, para cada dia,
 * onde ele trabalhou (obra), atestado ou folga. Um local por dia; o total de diárias sai por obra.
 */
export default function PresencaPorPessoa({ modo, onModo }: { modo: ModoPresenca; onModo: (modo: ModoPresenca) => void }) {
  const [params, setParams] = useSearchParams();
  const [pessoas, setPessoas] = useState<PessoaDisponivel[] | null>(null);
  const [erroPessoas, setErroPessoas] = useState("");
  const [buscaPessoa, setBuscaPessoa] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [revisao, setRevisao] = useState(0);
  const [salvando, setSalvando] = useState<string | null>(null);

  const hoje = useHoje();
  const { can } = useAuthz();
  const permissoes = permissoesPresenca(can);
  const somenteLeitura = !permissoes.registrar && !permissoes.editar && !permissoes.deletar;

  const referencia = isoValido(params.get("data")) ? (params.get("data") as string) : hoje;
  const intervalo = intervaloDaVisao("mes", referencia);
  const pessoaId = Number(params.get("pessoa")) || pessoas?.[0]?.id || null;
  const base = `${pessoaId}|${intervalo.from}`;

  useEffect(() => {
    presencaPessoaService
      .listarPessoas()
      .then(setPessoas)
      .catch(() => {
        setPessoas([]);
        setErroPessoas("Não foi possível carregar os colaboradores.");
        toast.error("Erro ao carregar colaboradores");
      });
  }, []);

  useEffect(() => {
    if (!pessoaId) return;
    let ativo = true;
    presencaPessoaService
      .resumo(pessoaId, intervalo.from, intervalo.to)
      .then((resumo) => { if (ativo) setResultado({ base, resumo, erro: "" }); })
      .catch((e) => { if (ativo) setResultado({ base, resumo: null, erro: erroApi(e, "Não foi possível carregar as presenças.") }); });
    return () => { ativo = false; };
  }, [pessoaId, intervalo.from, intervalo.to, base, revisao]);

  function atualizar(mudancas: Record<string, string | null>) {
    setParams(
      (atuais) => {
        const novos = new URLSearchParams(atuais);
        Object.entries(mudancas).forEach(([chave, valor]) => (valor === null ? novos.delete(chave) : novos.set(chave, valor)));
        return novos;
      },
      { replace: true },
    );
  }

  const pronto = resultado?.base === base;
  const resumo = pronto ? resultado.resumo : null;
  const erro = pronto ? resultado.erro : "";
  const carregando = !!pessoaId && !pronto;

  // A lupa reduz a lista de colaboradores; quem está selecionado nunca some das opções.
  const pessoasVisiveis = useMemo(() => {
    const termo = buscaPessoa.trim().toLowerCase();
    return (pessoas ?? []).filter(
      (p) => !termo || `${p.nome} ${cargoLabel(p.cargo)}`.toLowerCase().includes(termo) || p.id === pessoaId,
    );
  }, [pessoas, buscaPessoa, pessoaId]);

  const pessoaSelecionada = pessoas?.find((p) => p.id === pessoaId) ?? resumo?.funcionario ?? null;
  const meses = mesesDisponiveis(hoje);
  const opcoesMes = meses.some((m) => m.valor === intervalo.from)
    ? meses
    : [{ valor: intervalo.from, rotulo: rotuloIntervalo("mes", intervalo) }, ...meses];

  async function escolher(dia: DiaPessoa, escolha: string) {
    if (!pessoaId || salvando) return;
    setSalvando(dia.data);
    try {
      await presencaPessoaService.registrar(pessoaId, [registroDaEscolha(dia.data, escolha)]);
      setRevisao((r) => r + 1);
    } catch (e) {
      toast.error(erroApi(e, "Não foi possível salvar o dia"));
      setRevisao((r) => r + 1);
    } finally {
      setSalvando(null);
    }
  }

  const totais = resumo?.resumo;
  const cartoes = [
    { rotulo: "Diárias", valor: totais?.diarias, detalhe: "trabalho em obra + atestados", icone: CalendarCheck, classe: "" },
    { rotulo: "Atestados", valor: totais?.atestados, detalhe: "contam como diária", icone: Stethoscope, classe: "" },
    { rotulo: "Folgas", valor: totais?.folgas, detalhe: "não contam diária", icone: Coffee, classe: "" },
    {
      rotulo: "Pendências",
      valor: totais?.pendentes,
      detalhe: "dias úteis sem registro",
      icone: CircleAlert,
      classe: totais?.pendentes ? styles.alertaPendente : "",
    },
  ];

  return (
    <section className={styles.pagina} aria-label="Presença por pessoa">
      <header className={`${styles.header} ${styles.headerComModo}`}>
        <div>
          <h1>Presenças</h1>
          <p>
            Veja o mês de cada colaborador, como na planilha: em qual obra trabalhou em cada dia e o total de diárias.
            {somenteLeitura && " Você tem acesso somente para consulta."}
          </p>
        </div>
        <SeletorModoPresenca modo={modo} onChange={onModo} />
      </header>

      <section className={styles.filtros} aria-label="Filtros">
        <div className={styles.campoObra}>
          <label htmlFor="seletor-pessoa">Colaborador</label>
          <div className={tabela.seletorPessoa}>
            <span className={styles.busca}>
              <Search size={18} />
              <input
                value={buscaPessoa}
                onChange={(e) => setBuscaPessoa(e.target.value)}
                placeholder="Pesquisar colaborador"
                aria-label="Pesquisar colaborador"
              />
            </span>
            <select
              id="seletor-pessoa"
              value={pessoaId ?? ""}
              onChange={(e) => atualizar({ pessoa: e.target.value })}
              disabled={!pessoas || pessoas.length === 0}
            >
              {!pessoas && <option value="">Carregando colaboradores...</option>}
              {pessoas?.length === 0 && <option value="">{erroPessoas || "Nenhum colaborador alocado"}</option>}
              {pessoasVisiveis.map((pessoa) => (
                <option key={pessoa.id} value={pessoa.id}>
                  {pessoa.nome} · {cargoLabel(pessoa.cargo)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.navegacao}>
          <button type="button" className={styles.seta} onClick={() => atualizar({ data: deslocar("mes", referencia, -1) })} aria-label="Mês anterior">
            <ChevronLeft size={18} />
          </button>
          <label className={styles.seletorMes}>
            <span className={styles.srOnly}>Mês</span>
            <select value={intervalo.from} onChange={(e) => atualizar({ data: e.target.value })}>
              {opcoesMes.map((mes) => (
                <option key={mes.valor} value={mes.valor}>{mes.rotulo}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={styles.seta}
            onClick={() => atualizar({ data: deslocar("mes", referencia, 1) })}
            disabled={intervalo.to >= hoje}
            aria-label="Próximo mês"
          >
            <ChevronRight size={18} />
          </button>
          <button
            type="button"
            className={styles.botaoHoje}
            onClick={() => atualizar({ data: hoje })}
            disabled={intervalo.from <= hoje && hoje <= intervalo.to}
          >
            Este mês
          </button>
        </div>
      </section>

      <section className={styles.metricas} aria-label="Resumo do mês">
        {cartoes.map(({ rotulo, valor, detalhe, icone: Icone, classe }) => (
          <div key={rotulo} className={`${styles.metrica} ${classe}`}>
            <Icone />
            <span>{rotulo}</span>
            <strong>{valor === undefined ? "–" : valor}</strong>
            <small>{detalhe}</small>
          </div>
        ))}
      </section>

      <section className={styles.tabelaContainer}>
        <div className={styles.tabelaHeader}>
          <div>
            <h2>{pessoaSelecionada?.nome ?? "Colaborador"}</h2>
            <p>
              Escolha onde a pessoa trabalhou em cada dia. A alteração é salva na hora e vale um local por dia.
            </p>
          </div>
        </div>

        {erroPessoas && !pessoas?.length ? (
          <div role="alert" className={styles.estado}>{erroPessoas}</div>
        ) : pessoas && pessoas.length === 0 ? (
          <div className={styles.estado}>Nenhum colaborador alocado em obras que você gerencia.</div>
        ) : erro ? (
          <div role="alert" className={styles.estado}>
            {erro}{" "}
            <button type="button" className={styles.linkBotao} onClick={() => setRevisao((r) => r + 1)}>Tentar novamente</button>
          </div>
        ) : carregando || !resumo ? (
          <div className={styles.estado}>Carregando presenças...</div>
        ) : (
          <div className={tabela.conteudo}>
            <div className={tabela.rolagem}>
              <table className={tabela.tabela}>
                <caption className={styles.srOnly}>Dias de {resumo.funcionario.nome} em {rotuloIntervalo("mes", intervalo)}</caption>
                <thead>
                  <tr>
                    <th scope="col">Data</th>
                    <th scope="col">Dia</th>
                    <th scope="col">Local de trabalho</th>
                    <th scope="col" className={tabela.numero}>Diária</th>
                  </tr>
                </thead>
                <tbody>
                  {resumo.dias.map((dia) => {
                    const valor = valorDoDia(dia);
                    const acoes = podeAlterarDia(dia, resumo.hoje, permissoes);
                    const disponiveis = obrasNaData(resumo.obras, dia.data);
                    // A obra do registro aparece mesmo que a alocação tenha acabado depois (ou que seja de outra obra).
                    const obraDoDia = dia.obraId !== null && !disponiveis.some((o) => o.id === dia.obraId);
                    const fim = ehFimDeSemana(dia.data);
                    const travado = !acoes.escolher && !(acoes.limpar && valor !== "");
                    return (
                      <tr
                        key={dia.data}
                        className={`${fim ? tabela.fimDeSemana : ""} ${dia.tipo === "PENDENTE" ? tabela.pendente : ""}`}
                      >
                        <td>{formatarData(dia.data).slice(0, 5)}</td>
                        <td className={tabela.diaSemana}>{diaSemanaCurto(dia.data)}</td>
                        <td>
                          <select
                            className={`${tabela.escolha} ${valor.startsWith("obra:") ? tabela.escolhaObra : ""}`}
                            aria-label={`Local de trabalho em ${formatarData(dia.data)}`}
                            value={valor}
                            disabled={travado || salvando !== null}
                            aria-busy={salvando === dia.data}
                            onChange={(e) => void escolher(dia, e.target.value)}
                          >
                            <option value="" disabled={!acoes.limpar && valor !== ""}>
                              {dia.data > resumo.hoje ? ROTULO_TIPO_PESSOA.FUTURO : valor === "" ? "Sem registro" : "Sem registro (limpar)"}
                            </option>
                            {obraDoDia && <option value={`obra:${dia.obraId}`}>{dia.obraTitulo}</option>}
                            {disponiveis.map((obra) => (
                              <option key={obra.id} value={`obra:${obra.id}`} disabled={!acoes.escolher}>{obra.titulo}</option>
                            ))}
                            <option value="ATESTADO" disabled={!acoes.escolher}>Atestado</option>
                            <option value="FOLGA" disabled={!acoes.escolher}>Folga</option>
                            {valor === "FALTA" && <option value="FALTA" disabled>Falta (registrada na obra)</option>}
                          </select>
                        </td>
                        <td className={tabela.numero}>{dia.diaria}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={3}>Total de diárias</th>
                    <td className={tabela.numero}>{resumo.resumo.diarias}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <aside className={tabela.resumoObras} aria-label="Resumo por obra">
              <h3>Resumo por obra</h3>
              <table className={tabela.tabelaResumo}>
                <thead>
                  <tr>
                    <th scope="col">Obra</th>
                    <th scope="col" className={tabela.numero}>Diárias</th>
                  </tr>
                </thead>
                <tbody>
                  {resumo.resumo.porObra.map((linha) => (
                    <tr key={linha.obraId}>
                      <td>{linha.obraTitulo}</td>
                      <td className={tabela.numero}>{linha.diarias}</td>
                    </tr>
                  ))}
                  {resumo.resumo.atestados > 0 && (
                    <tr>
                      <td>Atestado</td>
                      <td className={tabela.numero}>{resumo.resumo.atestados}</td>
                    </tr>
                  )}
                  {resumo.resumo.porObra.length === 0 && resumo.resumo.atestados === 0 && (
                    <tr>
                      <td colSpan={2} className={tabela.vazio}>Nenhuma diária no mês.</td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    <td className={tabela.numero}>{resumo.resumo.diarias}</td>
                  </tr>
                </tfoot>
              </table>
              <p className={tabela.nota}>
                {textoDiarias(resumo.resumo.diarias)} no mês
                {resumo.resumo.faltas > 0 && ` · ${resumo.resumo.faltas} ${resumo.resumo.faltas === 1 ? "falta" : "faltas"}`}.
                Valores em dinheiro não são calculados nesta tela.
              </p>
            </aside>
          </div>
        )}
      </section>
    </section>
  );
}
