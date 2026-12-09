import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CalendarCheck,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleSlash,
  Download,
  Percent,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import styles from "./GestaoPresenca.module.css";
import { obraService, type Obra } from "../../Service/Obras/obraService";
import type { RegistroPresenca, StatusDia } from "../../Service/Presencas/presencaService";
import { useHoje } from "../../Hooks/useHoje";
import { useAuthz } from "../../Hooks/useAuthz";
import { cargoLabel } from "../../Constants/cargos";
import RegistroDiario from "./RegistroDiario";
import PresencaPorPessoa from "./PresencaPorPessoa";
import SeletorModoPresenca, { type ModoPresenca } from "./SeletorModoPresenca";
import QuadroPresenca, { LegendaPresenca } from "./QuadroPresenca";
import { useResumoPresenca } from "./useResumoPresenca";
import {
  VISOES,
  deslocar,
  diasNoIntervalo,
  formatarFrequencia,
  gerarCsv,
  intervaloDaVisao,
  isoValido,
  mesesDisponiveis,
  pendenciasComoPresenca,
  permissoesPresenca,
  plural,
  rotuloIntervalo,
  totalizarEquipe,
  type Visao,
} from "./presencaUtils";

type Filtro = Extract<StatusDia, "PRESENTE" | "AUSENTE" | "PENDENTE"> | null;

const ehVisao = (valor: string | null): valor is Visao => VISOES.some((v) => v.valor === valor);

/** Controle de presença: "Por obra" (equipe da obra, dia/semana/mês) ou "Por pessoa" (mês de um colaborador, como a planilha). */
export default function GestaoPresenca() {
  const [params, setParams] = useSearchParams();
  const modo: ModoPresenca = params.get("modo") === "pessoa" ? "pessoa" : "obra";

  // Cada modo tem seus próprios parâmetros na URL; a data é compartilhada para o mês escolhido não se perder.
  function mudarModo(novo: ModoPresenca) {
    setParams(
      (atuais) => {
        const novos = new URLSearchParams();
        const data = atuais.get("data");
        if (data) novos.set("data", data);
        if (novo === "pessoa") novos.set("modo", "pessoa");
        return novos;
      },
      { replace: true },
    );
  }

  return modo === "pessoa" ? <PresencaPorPessoa modo={modo} onModo={mudarModo} /> : <PresencaPorObra modo={modo} onModo={mudarModo} />;
}

function PresencaPorObra({ modo, onModo }: { modo: ModoPresenca; onModo: (modo: ModoPresenca) => void }) {
  const [params, setParams] = useSearchParams();
  const [obras, setObras] = useState<Obra[]>([]);
  const [erroObras, setErroObras] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>(null);
  const [preenchimento, setPreenchimento] = useState<RegistroPresenca[] | null>(null);

  const hoje = useHoje();
  const { can } = useAuthz();
  const permissoes = permissoesPresenca(can);
  const somenteLeitura = !permissoes.registrar && !permissoes.editar;

  // Estado de navegação na URL: o link vindo da obra abre direto nela e recarregar mantém a visão.
  const visao: Visao = ehVisao(params.get("visao")) ? (params.get("visao") as Visao) : "dia";
  const referencia = isoValido(params.get("data")) ? (params.get("data") as string) : hoje;
  const obraId = Number(params.get("obra")) || obras[0]?.id || null;
  const intervalo = intervaloDaVisao(visao, referencia);
  const ehDia = visao === "dia";

  const { resumo, carregando, erro, recarregar, registrar, limpar } = useResumoPresenca(obraId, intervalo.from, intervalo.to);

  useEffect(() => {
    obraService
      .listar()
      .then(setObras)
      .catch(() => {
        setErroObras("Não foi possível carregar as obras.");
        toast.error("Erro ao carregar obras");
      });
  }, []);

  useEffect(() => {
    if (!preenchimento) return;
    const fecharComEsc = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setPreenchimento(null);
    };
    document.addEventListener("keydown", fecharComEsc);
    return () => document.removeEventListener("keydown", fecharComEsc);
  }, [preenchimento]);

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

  const obraSelecionada = obras.find((obra) => obra.id === obraId) ?? null;
  const colaboradores = useMemo(() => resumo?.colaboradores ?? [], [resumo]);
  const totais = totalizarEquipe(colaboradores);
  const comFalta = colaboradores.filter((c) => c.dias.some((d) => d.status === "AUSENTE")).length;
  const comPendencia = colaboradores.filter((c) => c.dias.some((d) => d.status === "PENDENTE")).length;

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return colaboradores.filter(
      (c) =>
        (!termo || `${c.funcionarioNome} ${cargoLabel(c.funcionarioCargo)}`.toLowerCase().includes(termo)) &&
        (!filtro || c.dias.some((d) => d.status === filtro)),
    );
  }, [colaboradores, busca, filtro]);

  // Chamada por exceção no período: as pendências das pessoas na tela viram presença; depois marcam-se só as faltas.
  const pendenciasVisiveis = pendenciasComoPresenca(visiveis);
  const pessoasNoPreenchimento = new Set(preenchimento?.map((r) => r.funcionarioId)).size;

  const meses = mesesDisponiveis(hoje, obraSelecionada?.dtInicio);
  const opcoesMes = meses.some((m) => m.valor === intervalo.from)
    ? meses
    : [{ valor: intervalo.from, rotulo: rotuloIntervalo("mes", intervalo) }, ...meses];

  function exportarCsv() {
    if (!resumo) return;
    const blob = new Blob([gerarCsv(visiveis, intervalo)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `presencas-${(obraSelecionada?.titulo ?? "obra").toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-${intervalo.from}-a-${intervalo.to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function confirmarPreenchimento() {
    if (preenchimento) registrar(preenchimento);
    setPreenchimento(null);
  }

  const noIntervalo = visao === "mes" ? "no mês" : visao === "semana" ? "na semana" : "no dia";
  const cartoes: { filtro: Filtro; rotulo: string; valor: string; detalhe: string; icone: typeof CalendarCheck; classe?: string }[] = [
    {
      filtro: "PRESENTE",
      rotulo: "Presenças",
      valor: String(totais.presencas),
      detalhe: ehDia ? `de ${colaboradores.length} na equipe` : `${diasNoIntervalo(intervalo)} dias ${noIntervalo}`,
      icone: CalendarCheck,
    },
    {
      filtro: "AUSENTE",
      rotulo: "Faltas",
      valor: String(totais.faltas),
      detalhe: ehDia ? "registradas no dia" : `${plural(comFalta, "pessoa", "pessoas")} com falta`,
      icone: CircleSlash,
      classe: totais.faltas ? styles.alertaFalta : "",
    },
    {
      filtro: "PENDENTE",
      rotulo: "Pendências",
      valor: String(totais.pendentes),
      detalhe: ehDia ? "sem registro" : `${plural(comPendencia, "pessoa", "pessoas")} com pendência`,
      icone: CircleAlert,
      classe: totais.pendentes ? styles.alertaPendente : "",
    },
    {
      filtro: null,
      rotulo: "Frequência",
      valor: formatarFrequencia(totais.frequencia),
      detalhe: "presenças ÷ dias registrados",
      icone: Percent,
    },
  ];

  const mensagemVazio =
    colaboradores.length === 0 ? (
      <>
        Ninguém alocado nesta obra {ehDia ? "nesta data" : visao === "mes" ? "neste mês" : "nesta semana"}.{" "}
        {obraId && <Link to={`/obras/${obraId}/alocacoes`}>Gerenciar alocações</Link>}
      </>
    ) : (
      <>
        Nenhum colaborador corresponde aos filtros.{" "}
        <button type="button" className={styles.linkBotao} onClick={() => { setBusca(""); setFiltro(null); }}>
          Limpar filtros
        </button>
      </>
    );

  return (
    <section className={styles.pagina} aria-label="Gestão de presença">
      <header className={`${styles.header} ${styles.headerComModo}`}>
        <div>
          <h1>Presenças</h1>
          <p>
            Faça a chamada diária da equipe e acompanhe faltas e pendências por semana ou mês.
            {somenteLeitura && " Você tem acesso somente para consulta."}
          </p>
        </div>
        <SeletorModoPresenca modo={modo} onChange={onModo} />
      </header>

      <section className={styles.filtros} aria-label="Filtros">
        <label className={styles.campoObra}>
          Obra
          <select value={obraId ?? ""} onChange={(e) => atualizar({ obra: e.target.value })} disabled={obras.length === 0}>
            {obras.length === 0 && <option value="">{erroObras || "Carregando obras..."}</option>}
            {obras.map((obra) => (
              <option key={obra.id} value={obra.id}>
                {obra.titulo}
              </option>
            ))}
          </select>
        </label>

        <div className={styles.campo}>
          <span id="rotulo-visao">Visão</span>
          <div className={styles.segmentos} role="group" aria-labelledby="rotulo-visao">
            {VISOES.map((opcao) => (
              <button
                key={opcao.valor}
                type="button"
                aria-pressed={visao === opcao.valor}
                className={visao === opcao.valor ? styles.segmentoAtivo : ""}
                onClick={() => { setFiltro(null); atualizar({ visao: opcao.valor }); }}
              >
                {opcao.rotulo}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.navegacao}>
          <button type="button" className={styles.seta} onClick={() => atualizar({ data: deslocar(visao, referencia, -1) })} aria-label="Anterior">
            <ChevronLeft size={18} />
          </button>
          {visao === "mes" ? (
            <label className={styles.seletorMes}>
              <span className={styles.srOnly}>Mês</span>
              <select value={intervalo.from} onChange={(e) => atualizar({ data: e.target.value })}>
                {opcoesMes.map((mes) => (
                  <option key={mes.valor} value={mes.valor}>{mes.rotulo}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className={styles.rotuloData}>
              <span className={styles.srOnly}>Data de referência</span>
              <strong>{rotuloIntervalo(visao, intervalo)}</strong>
              <input
                type="date"
                value={referencia}
                max={hoje}
                onChange={(e) => isoValido(e.target.value) && atualizar({ data: e.target.value })}
                onClick={(e) => e.currentTarget.showPicker?.()}
                title="Escolher data"
              />
            </label>
          )}
          <button
            type="button"
            className={styles.seta}
            onClick={() => atualizar({ data: deslocar(visao, referencia, 1) })}
            disabled={intervalo.to >= hoje}
            aria-label="Próximo"
          >
            <ChevronRight size={18} />
          </button>
          <button
            type="button"
            className={styles.botaoHoje}
            onClick={() => atualizar({ data: hoje })}
            disabled={intervalo.from <= hoje && hoje <= intervalo.to}
          >
            Hoje
          </button>
        </div>

        <div className={styles.busca}>
          <Search size={18} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar colaborador ou função" aria-label="Buscar colaborador ou função" />
        </div>
      </section>

      <section className={styles.metricas} aria-label="Resumo">
        {cartoes.map(({ filtro: alvo, rotulo, valor, detalhe, icone: Icone, classe }) =>
          alvo ? (
            <button
              key={rotulo}
              type="button"
              className={`${styles.metrica} ${classe ?? ""} ${filtro === alvo ? styles.metricaAtiva : ""}`}
              aria-pressed={filtro === alvo}
              onClick={() => setFiltro(filtro === alvo ? null : alvo)}
              title={filtro === alvo ? "Mostrar todos" : `Mostrar só quem tem ${rotulo.toLowerCase()}`}
            >
              <Icone />
              <span>{rotulo}</span>
              <strong>{resumo ? valor : "–"}</strong>
              <small>{detalhe}</small>
            </button>
          ) : (
            <div key={rotulo} className={styles.metrica}>
              <Icone />
              <span>{rotulo}</span>
              <strong>{resumo ? valor : "–"}</strong>
              <small>{detalhe}</small>
            </div>
          ),
        )}
      </section>

      <section className={styles.tabelaContainer}>
        <div className={styles.tabelaHeader}>
          <div>
            <h2>{obraSelecionada?.titulo ?? "Obra"}</h2>
            <p>
              {ehDia
                ? "Marque Presente ou Falta para cada pessoa. A alteração é salva na hora."
                : "Clique na célula de uma pessoa para registrar o dia, ou no cabeçalho de um dia para abrir a chamada da equipe."}
            </p>
            {!ehDia && <LegendaPresenca />}
          </div>
          <div className={styles.acoesTabela}>
            {!ehDia && permissoes.registrar && pendenciasVisiveis.length > 0 && (
              <button type="button" className={styles.botaoPreencher} onClick={() => setPreenchimento(pendenciasVisiveis)}>
                <CheckCheck size={16} /> Marcar {plural(pendenciasVisiveis.length, "pendência", "pendências")} como presença
              </button>
            )}
            {resumo && colaboradores.length > 0 && (
              <button type="button" className={styles.botaoExportar} onClick={exportarCsv}>
                <Download size={16} /> Exportar CSV
              </button>
            )}
          </div>
        </div>

        {erro ? (
          <div role="alert" className={styles.estado}>
            {erro}{" "}
            <button type="button" className={styles.linkBotao} onClick={recarregar}>Tentar novamente</button>
          </div>
        ) : carregando || !resumo ? (
          <div className={styles.estado}>Carregando presenças...</div>
        ) : ehDia ? (
          <RegistroDiario
            colaboradores={visiveis}
            data={intervalo.from}
            hoje={resumo.hoje}
            permissoes={permissoes}
            onRegistrar={registrar}
            onLimpar={limpar}
            mensagemVazio={mensagemVazio}
          />
        ) : visiveis.length === 0 ? (
          <div className={styles.estado}>{mensagemVazio}</div>
        ) : (
          <QuadroPresenca
            colaboradores={visiveis}
            hoje={resumo.hoje}
            permissoes={permissoes}
            onRegistrar={registrar}
            onLimpar={limpar}
            onAbrirDia={(data) => { setFiltro(null); atualizar({ visao: "dia", data }); }}
          />
        )}
      </section>

      {preenchimento && (
        <div className={styles.dialogoFundo} onClick={() => setPreenchimento(null)}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="titulo-preenchimento"
            aria-describedby="texto-preenchimento"
            className={styles.dialogo}
            onClick={(evento) => evento.stopPropagation()}
          >
            <h3 id="titulo-preenchimento">Marcar {plural(preenchimento.length, "pendência", "pendências")} como presença?</h3>
            <p id="texto-preenchimento">
              Os dias úteis sem registro de <strong>{rotuloIntervalo(visao, intervalo)}</strong> passam a constar como presença para{" "}
              {plural(pessoasNoPreenchimento, "pessoa", "pessoas")}. Faltas e registros já feitos não mudam. Depois, marque só as faltas que faltarem.
            </p>
            <footer>
              <button type="button" className={styles.botaoCancelar} onClick={() => setPreenchimento(null)}>
                Cancelar
              </button>
              <button type="button" className={styles.botaoConfirmar} onClick={confirmarPreenchimento} autoFocus>
                Marcar presença
              </button>
            </footer>
          </div>
        </div>
      )}
    </section>
  );
}
