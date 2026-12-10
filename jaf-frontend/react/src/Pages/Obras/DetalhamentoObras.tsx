import { useCallback, useRef, useState, useEffect, type FormEvent } from "react";
import { useChaveIdempotencia } from "../../Utils/idempotencia";
import {
  Calendar,
  Search,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  History,
  CalendarClock,
  Pencil,
  Upload,
  X,
  Trash2,
} from "lucide-react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import styles from "./DetalhamentoObras.module.css";
import ControlePresenca from "../ControlePresenca/ControlePresenca";
import { obraService, type Obra, type PessoaDaObra } from "../../Service/Obras/obraService";
import { gastoService, type Gasto, type StatusReembolso } from "../../Service/Gastos/gastoService";
import { ocrService } from "../../Service/Gastos/ocrService";
import { notaFiscalService } from "../../Service/NotasFiscais/notaFiscalService";
import { alocacaoService, type AlocacaoObra } from "../../Service/Alocacoes/alocacaoService";
import PeriodoFiltro from "../../Components/PeriodoFiltro/PeriodoFiltro";
import {
  periodoFiltroInicial,
  resolverPeriodo,
  type PeriodoFiltroValue,
} from "../../Components/PeriodoFiltro/periodUtils";
import { toast } from "sonner";
import { Responsive } from "../../Components/Responsive/Responsive";
import FinanceiroObra from "../../Components/Financeiro/FinanceiroObra";
import ReembolsoModal from "../../Components/Financeiro/ReembolsoModal";
import NotasFiscaisGasto from "../../Components/NotasFiscais/NotasFiscaisGasto";
import ResumoReembolsos from "../../Components/Financeiro/ResumoReembolsos";
import ExportarGastosModal from "../../Components/ExportarGastos/ExportarGastosModal";
import HistoricoGastosModal from "../../Components/HistoricoGastos/HistoricoGastosModal";
import { descreverPeriodo, formatarQuando } from "../../Components/HistoricoGastos/historicoUtils";
import { historicoGastoService, type EntradaHistorico, type PeriodoEdicaoGastos } from "../../Service/Gastos/historicoGastoService";
import { dataValida, erroApi } from "../../Utils/financeiro";
import { tratarErroApi } from "../../Utils/erro";
import { validarNotaFiscal } from "../../Utils/arquivo";
import { diasEntreIso, formatarDataIso, hojeSaoPaulo } from "../../Utils/data";
import { useHoje } from "../../Hooks/useHoje";
import { logger } from "../../Utils/logger";
import { useAuthz } from "../../Hooks/useAuthz";
import { useDialogs } from "../../Components/Feedback/DialogContext";
import { useCurrencyMask } from "../../Hooks/useCurrencyMask";
import ImagemComPadrao from "../../Components/ImagemComPadrao/ImagemComPadrao";
import { FOTO_MAX_BYTES, IMAGEM_OBRA_PADRAO, TIPOS_FOTO_ACEITOS } from "../../Constants/imagens";
import { lerFiltroGastos, temFiltroGastos } from "../../Utils/filtrosGastosUrl";
import { nomeCategoria } from "../PainelObra/calculosPainel";

const ITENS_POR_PAGINA = 5;

const formatarMoeda = (valor: number) =>
  valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatarData = formatarDataIso;

const getIniciais = (nome: string) => {
  const palavras = nome.split(" ");
  if (palavras.length >= 2) {
    return (palavras[0][0] + palavras[1][0]).toUpperCase();
  }
  return nome.substring(0, 2).toUpperCase();
};

const cargoLabel = (cargo: string | null | undefined) =>
  cargo ? cargo.replace(/_/g, " ") : "Não definido";

const STATUS_REEMBOLSO: Record<StatusReembolso, { rotulo: string; classe: string }> = {
  PENDENTE: { rotulo: "Pendente", classe: styles.statusPendente },
  PARCIAL: { rotulo: "Parcial", classe: styles.statusParcial },
  PAGO: { rotulo: "Pago", classe: styles.statusPago },
};

const dataHoje = hojeSaoPaulo;

const METODOS_PAGAMENTO = [
  { value: "PIX", label: "Pix" },
  { value: "CARTAO_CREDITO", label: "Cartão de crédito" },
  { value: "CARTAO_DEBITO", label: "Cartão de débito" },
  { value: "DINHEIRO", label: "Dinheiro" },
];

const FILTROS_PAGAMENTO = [
  ...METODOS_PAGAMENTO,
  { value: "REEMBOLSO", label: "Reembolso" },
];

const normalizarMetodoPagamento = (metodo: string) => {
  const metodoNormalizado = metodo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/_/g, " ")
    .toLowerCase();

  if (metodoNormalizado.includes("pix")) return "PIX";
  if (metodoNormalizado.includes("debito")) return "CARTAO_DEBITO";
  if (metodoNormalizado.includes("credito") || metodoNormalizado.includes("cartao")) return "CARTAO_CREDITO";
  if (metodoNormalizado.includes("dinheiro") || metodoNormalizado.includes("especie")) return "DINHEIRO";
  if (metodoNormalizado.includes("reembolso")) return "REEMBOLSO";
  return metodo;
};

const metodoPagamentoLabel = (metodo: string) =>
  FILTROS_PAGAMENTO.find((item) => item.value === normalizarMetodoPagamento(metodo))?.label ??
  metodo
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/(^|\s)\S/g, (letra) => letra.toUpperCase());

const normalizarMetodoPagamentoOcr = (metodo: string | null | undefined) => {
  if (!metodo) return null;
  const metodoNormalizado = metodo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/_/g, " ")
    .toLowerCase();

  if (metodoNormalizado.includes("pix")) return "PIX";
  if (metodoNormalizado.includes("debito")) return "CARTAO_DEBITO";
  if (metodoNormalizado.includes("cartao") || metodoNormalizado.includes("credito")) return "CARTAO_CREDITO";
  if (metodoNormalizado.includes("dinheiro") || metodoNormalizado.includes("especie")) return "DINHEIRO";
  return null;
};

const formatarValorInput = (valor: number) =>
  valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function DetalhamentoObras() {
  const [searchParams, setSearchParams] = useSearchParams();
  // Filtros vindos da URL (clique no painel da obra) só valem ao abrir a tela.
  const [filtroUrl] = useState(() => lerFiltroGastos(searchParams));
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [controlePresencaAberto, setControlePresencaAberto] = useState(false);
  const [modalGastoAberto, setModalGastoAberto] = useState(false);
  const [modalEdicaoAberto, setModalEdicaoAberto] = useState(false);
  const [modalDeleteAberto, setModalDeleteAberto] = useState(false);
  const [modalExportacaoAberto, setModalExportacaoAberto] = useState(false);
  // undefined = fechado; null = histórico de todos os gastos da obra; gasto = histórico de um gasto.
  const [historicoGasto, setHistoricoGasto] = useState<Gasto | null | undefined>(undefined);
  const [salvandoGasto, setSalvandoGasto] = useState(false);
  const envioGastoEmCurso = useRef(false);
  const ocrEmCurso = useRef<AbortController | null>(null);
  const chaveGasto = useChaveIdempotencia();
  const [salvandoObra, setSalvandoObra] = useState(false);
  const [deletandoObra, setDeletandoObra] = useState(false);
  const [gastoReembolso, setGastoReembolso] = useState<Gasto | null>(null);
  const [gastoEditando, setGastoEditando] = useState<Gasto | null>(null);
  const [excluindoGastoId, setExcluindoGastoId] = useState<number | null>(null);
  const [revisaoFinanceira, setRevisaoFinanceira] = useState(0);
  const [filtroPessoa, setFiltroPessoa] = useState(filtroUrl.funcionario ? String(filtroUrl.funcionario) : "");
  const [filtroCategoria, setFiltroCategoria] = useState(filtroUrl.categoria ?? "");
  const [vindoDoPainel, setVindoDoPainel] = useState(() => temFiltroGastos(filtroUrl));
  const [filtroStatus, setFiltroStatus] = useState<StatusReembolso | "">("");
  const [filtroEditados, setFiltroEditados] = useState(!!filtroUrl.editados);
  const [periodoEdicao, setPeriodoEdicao] = useState<PeriodoEdicaoGastos | null>(null);
  const [carregandoGastos, setCarregandoGastos] = useState(false);
  const [erroGastos, setErroGastos] = useState("");
  const [buscaFinanceira, setBuscaFinanceira] = useState("");
  const [ordemFinanceira, setOrdemFinanceira] = useState<"data" | "valor" | "alfabetica">("data");
  const [filtroMetodoPagamento, setFiltroMetodoPagamento] = useState(filtroUrl.metodo ?? "TODOS");
  const [periodoFinanceiro, setPeriodoFinanceiro] = useState<PeriodoFiltroValue>(() =>
    filtroUrl.de || filtroUrl.ate
      ? { preset: "PERSONALIZADO", from: filtroUrl.de ?? "", to: filtroUrl.ate ?? "" }
      : periodoFiltroInicial());
  const [notaFiscalArquivo, setNotaFiscalArquivo] = useState<File | null>(null);
  const [notaFiscalJobId, setNotaFiscalJobId] = useState<string | null>(null);
  const [processandoNotaFiscal, setProcessandoNotaFiscal] = useState(false);
  const [mensagemNotaFiscal, setMensagemNotaFiscal] = useState<string | null>(null);
  const [fotoObraArquivo, setFotoObraArquivo] = useState<File | null>(null);
  const [removerFotoObra, setRemoverFotoObra] = useState(false);
  const [novoGasto, setNovoGasto] = useState({
    descricao: "",
    categoria: "MATERIAL",
    metodoPagamento: "PIX",
    etapa: "ETAPA 1",
    valor: "",
    dtGasto: dataHoje(),
    funcionarioId: "",
    reembolsoFuncionario: false,
  });
  const [edicaoObra, setEdicaoObra] = useState({
    titulo: "",
    orcamento: "",
    status: "EM_ANDAMENTO",
    dtInicio: dataHoje(),
    dtTerminoPrevisto: dataHoje(),
  });
  const { value: orcamentoEditavel, getNumericValue: getOrcamentoEditavelValue, setValue: setOrcamentoEditavel } = useCurrencyMask();
  const { value: valorGasto, getNumericValue: getValorGastoValue, setValue: setValorGasto } = useCurrencyMask();
  const [obra, setObra] = useState<Obra | null>(null);
  const [gastos, setGastos] = useState<Gasto[]>([]);
  const [pessoasObra, setPessoasObra] = useState<PessoaDaObra[]>([]);
  const [totalGastos, setTotalGastos] = useState(0);
  const [totalPaginasServidor, setTotalPaginasServidor] = useState(0);
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [alocacoes, setAlocacoes] = useState<AlocacaoObra[]>([]);
  const [carregando, setCarregando] = useState(true);
  
  const { id } = useParams<{ id: string }>();
  const hoje = useHoje();
  const hojeAnterior = useRef(hoje);
  const navegar = useNavigate();
  const { hash } = useLocation();
  const { can, isAdmin, podeRegistrarPagamento } = useAuthz();
  const { confirm } = useDialogs();
  const admin = isAdmin;
  // O PUT legado exige orçamento: não reenviar valor oculto ou inventar zero.
  const podeEditarObra = can("EDITAR_OBRA");
  const podeDeletarObra = can("DELETAR_OBRA");
  const podeCriarGasto = can("CRIAR_GASTO");
  const podeEditarGasto = can("EDITAR_GASTO");
  const podeDeletarGasto = can("DELETAR_GASTO");
  const podeVisualizarGastos = can("VISUALIZAR_GASTOS");
  // Fora do período de edição, só o administrador altera ou exclui gastos (o servidor também barra).
  const edicaoFechada = !!periodoEdicao && !periodoEdicao.aberto && !admin;
  const podeAlterarGasto = podeEditarGasto && !edicaoFechada;
  const podeExcluirGasto = podeDeletarGasto && !edicaoFechada;
  const podeVisualizarAlocacoes = can("VISUALIZAR_ALOCACOES");
  const podeRegistrarPresenca = can("VISUALIZAR_PRESENCAS");
  const podeGerarRelatorio = can("GERAR_RELATORIO");

  const carregarDados = useCallback(async () => {
      try {
        setCarregando(true);
        
        // Se não houver ID, pega a primeira obra
        let obraData: Obra | null;
        if (id) {
          obraData = await obraService.buscarPorId(parseInt(id));
        } else {
          const obras = await obraService.listar();
          obraData = obras[0] || null;
        }
        
        setObra(obraData);
        if (!obraData) { setGastos([]); setAlocacoes([]); return; }
        const orcamentoFormatado = obraData.orcamento ? Number(obraData.orcamento).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";
        setOrcamentoEditavel(orcamentoFormatado);
        setEdicaoObra({
          titulo: obraData.titulo,
          orcamento: orcamentoFormatado,
          status: obraData.status,
          dtInicio: obraData.dtInicio,
          dtTerminoPrevisto: obraData.dtTerminoPrevisto,
        });

        if (obraData) {
          const [alocacoesResultado] = await Promise.allSettled([
            podeVisualizarAlocacoes ? alocacaoService.listarPorObra(obraData.id) : Promise.resolve([]),
          ]);
          const alocacoesData = alocacoesResultado.status === "fulfilled" ? alocacoesResultado.value : [];
          if (alocacoesResultado.status === "rejected") toast.error("Não foi possível carregar as alocações");
          setAlocacoes(alocacoesData);
          setNovoGasto((gastoAtual) => ({
            ...gastoAtual,
            funcionarioId:
              gastoAtual.funcionarioId || String(alocacoesData[0]?.funcionario.id ?? ""),
          }));
        }
      } catch (error) {
        logger.erro("Erro ao carregar dados da obra", error);
        toast.error("Erro ao carregar detalhes da obra");
      } finally {
        setCarregando(false);
      }
  }, [id, podeVisualizarAlocacoes, setOrcamentoEditavel]);

  const obraId = obra?.id;
  const ultimaObraId = useRef<number | undefined>(undefined);
  useEffect(() => {
    // Trocar de obra limpa os filtros da anterior; na primeira carga ficam os que vieram da URL.
    if (obraId !== undefined) {
      if (ultimaObraId.current !== undefined && ultimaObraId.current !== obraId) {
        setFiltroPessoa("");
        setFiltroStatus("");
        setFiltroCategoria("");
        setFiltroEditados(false);
      }
      ultimaObraId.current = obraId;
    }
    setGastoReembolso(null);
    setPessoasObra([]);
    setTotalGastos(0);
  }, [obraId]);

  // Quem aparece no filtro de pessoa: alocados na obra e autores de gastos que já saíram dela.
  useEffect(() => {
    if (!obraId || !podeVisualizarGastos) { setPessoasObra([]); return; }
    let ativo = true;
    obraService.listarPessoas(obraId)
      .then((pessoas) => { if (ativo) setPessoasObra(pessoas); })
      .catch(() => { if (ativo) setPessoasObra([]); });
    return () => { ativo = false; };
  }, [obraId, podeVisualizarGastos, revisaoFinanceira]);

  // Período de edição dos gastos: some da tela quando não há limite configurado.
  useEffect(() => {
    if (!obraId || !podeVisualizarGastos) { setPeriodoEdicao(null); return; }
    let ativo = true;
    historicoGastoService.periodoEdicao(obraId)
      .then((periodo) => { if (ativo) setPeriodoEdicao(periodo); })
      .catch(() => { if (ativo) setPeriodoEdicao(null); });
    return () => { ativo = false; };
  }, [obraId, podeVisualizarGastos]);

  useEffect(() => () => ocrEmCurso.current?.abort(), []);

  // Tela aberta de um dia para o outro: a data padrão do gasto acompanha o dia, mas só se a pessoa não a alterou.
  useEffect(() => {
    if (hojeAnterior.current === hoje) return;
    const anterior = hojeAnterior.current;
    hojeAnterior.current = hoje;
    setNovoGasto((gasto) => (gasto.dtGasto === anterior ? { ...gasto, dtGasto: hoje } : gasto));
  }, [hoje]);

  // Evita uma requisição a cada tecla na busca.
  useEffect(() => {
    const espera = setTimeout(() => setBuscaAplicada(buscaFinanceira.trim()), 300);
    return () => clearTimeout(espera);
  }, [buscaFinanceira]);

  const { from: periodoDe, to: periodoAte } = resolverPeriodo(periodoFinanceiro);

  useEffect(() => {
    if (!obraId || !podeVisualizarGastos) { setGastos([]); setTotalGastos(0); setTotalPaginasServidor(0); return; }
    if (periodoDe && periodoAte && periodoDe > periodoAte) {
      setGastos([]); setTotalGastos(0); setTotalPaginasServidor(0);
      setErroGastos("A data inicial não pode ser posterior à data final.");
      return;
    }
    const controle = new AbortController();
    setCarregandoGastos(true);
    setErroGastos("");
    const ordenacao = ordemFinanceira === "valor"
      ? { sortBy: "valor" as const, sortDir: "desc" as const }
      : ordemFinanceira === "alfabetica"
        ? { sortBy: "descricao" as const, sortDir: "asc" as const }
        : { sortBy: "dtGasto" as const, sortDir: "desc" as const };
    gastoService.listarPaginado({
      obraId,
      page: paginaAtual - 1,
      size: ITENS_POR_PAGINA,
      ...ordenacao,
      funcionarioId: filtroPessoa ? Number(filtroPessoa) : undefined,
      statusReembolso: filtroStatus || undefined,
      metodoPagamento: filtroMetodoPagamento === "TODOS" ? undefined : filtroMetodoPagamento,
      categoria: filtroCategoria || undefined,
      from: periodoDe ?? undefined,
      to: periodoAte ?? undefined,
      busca: buscaAplicada || undefined,
      editados: filtroEditados || undefined,
    }, controle.signal)
      .then((pagina) => {
        setGastos(pagina.content);
        setTotalGastos(pagina.totalElements);
        setTotalPaginasServidor(pagina.totalPages);
        // Excluir o último item da última página deixa a página atual vazia: volta para a última existente.
        if (pagina.content.length === 0 && pagina.totalPages > 0 && paginaAtual > pagina.totalPages) {
          setPaginaAtual(pagina.totalPages);
        }
      })
      .catch((e: unknown) => {
        if (controle.signal.aborted) return;
        setGastos([]); setTotalGastos(0); setTotalPaginasServidor(0);
        setErroGastos(erroApi(e, "Não foi possível carregar os gastos. Atualize para tentar novamente."));
      })
      .finally(() => { if (!controle.signal.aborted) setCarregandoGastos(false); });
    return () => controle.abort();
  }, [obraId, podeVisualizarGastos, paginaAtual, ordemFinanceira, filtroPessoa, filtroStatus, filtroMetodoPagamento,
    filtroCategoria, periodoDe, periodoAte, buscaAplicada, filtroEditados, revisaoFinanceira]);
  useEffect(() => {
    carregarDados();
  }, [carregarDados, id]);

  useEffect(() => {
    if (searchParams.get("editar") === "1" && podeEditarObra) {
      setModalEdicaoAberto(true);
    }
  }, [podeEditarObra, searchParams]);

  useEffect(() => {
    setPaginaAtual(1);
  }, [buscaAplicada, ordemFinanceira, filtroMetodoPagamento, periodoFinanceiro, filtroPessoa, filtroStatus, filtroCategoria, filtroEditados]);

  // Vindo do painel (#gastos): rola até a tabela. Os resumos acima dela terminam de carregar depois e a empurram
  // para baixo, então a tela acompanha a tabela por até 2 s, ou até a pessoa rolar por conta própria.
  const rolouParaGastos = useRef(false);
  useEffect(() => {
    if (rolouParaGastos.current || carregando || hash !== "#gastos") return;
    const alvo = document.getElementById("gastos");
    if (!alvo) return;
    rolouParaGastos.current = true;
    const rolar = () => alvo.scrollIntoView({ block: "start" });
    rolar();
    if (typeof ResizeObserver === "undefined" || !alvo.parentElement) return;
    const observador = new ResizeObserver(rolar);
    observador.observe(alvo.parentElement);
    const eventos = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    const parar = () => {
      observador.disconnect();
      clearTimeout(limite);
      eventos.forEach((evento) => window.removeEventListener(evento, parar));
    };
    const limite = setTimeout(parar, 2000);
    eventos.forEach((evento) => window.addEventListener(evento, parar, { passive: true }));
    return parar;
  }, [carregando, hash]);

  function limparFiltrosGastos() {
    setFiltroPessoa(""); setFiltroStatus(""); setFiltroMetodoPagamento("TODOS"); setFiltroCategoria(""); setFiltroEditados(false);
    setPeriodoFinanceiro(periodoFiltroInicial()); setBuscaFinanceira(""); setVindoDoPainel(false);
    setSearchParams({}, { replace: true });
  }

  // Calcular dias restantes
  const calcularDiasRestantes = () => {
    if (!obra?.dtTerminoPrevisto) return 0;
    const diffDays = diasEntreIso(hoje, obra.dtTerminoPrevisto);
    return diffDays > 0 ? diffDays : 0;
  };

  const totalPaginas = totalPaginasServidor;
  const paginaVisivel = Math.min(paginaAtual, Math.max(1, totalPaginas));
  // A página já chega filtrada, ordenada e fatiada pelo servidor.
  const gastosExibidos = gastos;
  // O rascunho evita perder o que foi digitado se a sessão expirar; só vive na aba e não guarda dados pessoais.
  const chaveRascunho = obra ? `rascunho-gasto-${obra.id}` : null;

  function atualizarNovoGasto(campo: keyof typeof novoGasto, valor: string | boolean) {
    setNovoGasto((gastoAtual) => {
      const proximo = { ...gastoAtual, [campo]: valor };
      if (chaveRascunho && !gastoEditando) sessionStorage.setItem(chaveRascunho, JSON.stringify(proximo));
      return proximo;
    });
  }

  function limparNotaFiscal() {
    setNotaFiscalArquivo(null);
    setNotaFiscalJobId(null);
    setMensagemNotaFiscal(null);
  }

  function selecionarNotaFiscal(arquivo: File | null) {
    if (!arquivo) {
      setNotaFiscalArquivo(null);
      setNotaFiscalJobId(null);
      return;
    }
    const erroArquivo = validarNotaFiscal(arquivo);
    if (erroArquivo) {
      toast.error(erroArquivo);
      return;
    }
    setNotaFiscalArquivo(arquivo);
    // Outro arquivo invalida a leitura do OCR feita com o anterior.
    setNotaFiscalJobId(null);
    setMensagemNotaFiscal(null);
  }

  function selecionarFotoObra(arquivo: File | null) {
    if (!arquivo) return;
    if (!TIPOS_FOTO_ACEITOS.split(",").includes(arquivo.type) || arquivo.size > FOTO_MAX_BYTES) {
      toast.error("Envie uma imagem JPG, PNG, WEBP ou GIF de até 5 MB");
      return;
    }
    setFotoObraArquivo(arquivo);
    setRemoverFotoObra(false);
  }

  function fecharModalGasto() {
    if (salvandoGasto || processandoNotaFiscal) return;
    setModalGastoAberto(false);
    setGastoEditando(null);
    setValorGasto("");
    limparNotaFiscal();
  }

  function atualizarEdicaoObra(campo: keyof typeof edicaoObra, valor: string) {
    setEdicaoObra((obraAtual) => ({ ...obraAtual, [campo]: valor }));
  }

  function fecharModalEdicao() {
    setModalEdicaoAberto(false);
    setFotoObraArquivo(null);
    setRemoverFotoObra(false);
    if (searchParams.get("editar")) {
      setSearchParams({});
    }
  }

  async function aplicarFotoObra(obraSalva: Obra) {
    try {
      if (fotoObraArquivo) return await obraService.enviarFoto(obraSalva.id, fotoObraArquivo);
      if (removerFotoObra && obraSalva.fotoUrl) return await obraService.removerFoto(obraSalva.id);
    } catch (error) {
      toast.warning(erroApi(error, "Obra salva, mas não foi possível atualizar a foto"));
    }
    return obraSalva;
  }

  async function salvarEdicaoObra(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();

    if (!obra) return;

    // Só o ADMIN vê e altera o orçamento; os demais salvam pelo PATCH, sem esse campo.
    const orcamento = admin ? getOrcamentoEditavelValue() : null;
    if (admin && (orcamento === null || orcamento <= 0)) {
      toast.error("Informe um orçamento positivo com até duas casas decimais");
      return;
    }
    if (!podeEditarObra || edicaoObra.titulo.trim().length < 5 || edicaoObra.dtTerminoPrevisto < edicaoObra.dtInicio) {
      toast.error("Verifique o título e o intervalo de datas da obra"); return;
    }

    try {
      setSalvandoObra(true);
      const dadosObra = {
        titulo: edicaoObra.titulo.trim(),
        status: edicaoObra.status,
        dtInicio: edicaoObra.dtInicio,
        dtTerminoPrevisto: edicaoObra.dtTerminoPrevisto,
        versao: obra.versao,
      };
      const obraAtualizada = admin && orcamento !== null
        ? await obraService.atualizar(obra.id, { ...dadosObra, orcamento: String(orcamento) })
        : await obraService.atualizarParcial(obra.id, dadosObra);
      // A foto vai depois dos dados; a resposta dela já traz a nova versão da obra.
      setObra(await aplicarFotoObra(obraAtualizada));
      if (obraAtualizada.orcamento) {
        setOrcamentoEditavel(Number(obraAtualizada.orcamento).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      }
      fecharModalEdicao();
      toast.success("Obra atualizada com sucesso");
    } catch (error) {
      logger.erro("Erro ao atualizar obra", error);
      toast.error(erroApi(error, "Não foi possível atualizar a obra"));
      if (tratarErroApi(error).code === "STALE_VERSION") {
        fecharModalEdicao();
        void carregarDados();
      }
    } finally {
      setSalvandoObra(false);
    }
  }

  async function cadastrarGasto(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();

    if (!obra || !novoGasto.funcionarioId) {
      toast.error("Selecione um funcionário alocado na obra");
      return;
    }

    const valor = getValorGastoValue();
    if (valor === null || valor <= 0) {
      toast.error("Informe um valor positivo com até duas casas decimais e dentro do limite seguro");
      return;
    }
    if (!novoGasto.descricao.trim() || !dataValida(novoGasto.dtGasto, dataHoje())) {
      toast.error("Informe uma descrição e uma data válida até hoje");
      return;
    }

    if (envioGastoEmCurso.current) return;
    envioGastoEmCurso.current = true;
    try {
      setSalvandoGasto(true);
      const payload = {
        descricao: novoGasto.descricao.trim(),
        categoria: novoGasto.categoria,
        metodoPagamento: novoGasto.reembolsoFuncionario ? "REEMBOLSO" : novoGasto.metodoPagamento,
        etapa: novoGasto.etapa,
        valor,
        dtGasto: novoGasto.dtGasto,
        funcionarioId: Number(novoGasto.funcionarioId),
        obraId: obra.id,
      };
      const gastoSalvo = gastoEditando
        ? await gastoService.atualizar(gastoEditando.id, { ...payload, versao: gastoEditando.versao })
        : await gastoService.criar(payload, chaveGasto.atual());
      if (!gastoEditando) chaveGasto.renovar();
      if (notaFiscalArquivo) {
        try {
          // Com a leitura do OCR concluída, o arquivo já está no servidor e só passa a ser a nota deste gasto.
          if (notaFiscalJobId) await notaFiscalService.anexarDoOcr(gastoSalvo.id, notaFiscalJobId);
          else await notaFiscalService.anexar(gastoSalvo.id, notaFiscalArquivo);
        } catch (error) {
          setGastoEditando(gastoSalvo);
          setRevisaoFinanceira((r) => r + 1);
          setMensagemNotaFiscal(erroApi(error, "O gasto foi salvo, mas a nota não foi anexada. Tente novamente."));
          toast.warning("Gasto salvo. Não foi possível anexar a nota fiscal.");
          return;
        }
      }
      if (chaveRascunho) sessionStorage.removeItem(chaveRascunho);
      setRevisaoFinanceira((r) => r + 1);
      setModalGastoAberto(false);
      setGastoEditando(null);
      setValorGasto("");
      limparNotaFiscal();
      setNovoGasto({
        descricao: "",
        categoria: "MATERIAL",
        metodoPagamento: "PIX",
        etapa: "ETAPA 1",
        valor: "",
        dtGasto: dataHoje(),
        funcionarioId: String(alocacoes[0]?.funcionario.id ?? ""),
        reembolsoFuncionario: false,
      });
      toast.success(gastoEditando ? "Gasto atualizado" : "Gasto adicionado à obra");
    } catch (error) {
      logger.erro("Erro ao cadastrar gasto", error);
      toast.error(erroApi(error, "Não foi possível salvar o gasto"));
      if (tratarErroApi(error).code === "STALE_VERSION") {
        setModalGastoAberto(false);
        setGastoEditando(null);
        setRevisaoFinanceira((r) => r + 1);
      }
    } finally {
      envioGastoEmCurso.current = false;
      setSalvandoGasto(false);
    }
  }

  async function processarNotaFiscal() {
    if (!notaFiscalArquivo) {
      toast.error("Selecione a foto ou PDF da nota fiscal");
      return;
    }

    // Sair da tela cancela a consulta em andamento (ver efeito de limpeza abaixo).
    ocrEmCurso.current?.abort();
    const controle = new AbortController();
    ocrEmCurso.current = controle;
    try {
      setProcessandoNotaFiscal(true);
      setMensagemNotaFiscal(null);
      const resultado = await ocrService.processarNotaFiscal(notaFiscalArquivo, controle.signal);

      if (!resultado.sucesso) {
        setMensagemNotaFiscal(resultado.mensagem);
        toast.error(resultado.mensagem || "Não foi possível processar a nota fiscal");
        return;
      }

      const metodoPagamento = normalizarMetodoPagamentoOcr(resultado.metodoPagamento);
      const descricao = [resultado.materialInsumo, resultado.descricaoAdicional]
        .filter(Boolean)
        .join(" - ")
        .slice(0, 255);

      setNovoGasto((gastoAtual) => ({
        ...gastoAtual,
        descricao: descricao || gastoAtual.descricao,
        valor: resultado.valor ? formatarValorInput(resultado.valor) : gastoAtual.valor,
        dtGasto: resultado.dtGasto || gastoAtual.dtGasto,
        metodoPagamento: metodoPagamento || gastoAtual.metodoPagamento,
      }));
      // O campo Valor exibe e envia o valor da máscara de moeda; sem isto o valor lido da nota não aparecia.
      if (resultado.valor) setValorGasto(formatarValorInput(resultado.valor));
      setNotaFiscalJobId(resultado.jobId ?? null);

      setMensagemNotaFiscal(resultado.mensagem);
      toast.success("Campos preenchidos a partir da nota fiscal");
    } catch (error) {
      if (controle.signal.aborted) return;
      logger.erro("Erro ao processar nota fiscal", error);
      toast.error(tratarErroApi(error, "Não foi possível processar a nota fiscal").mensagem);
    } finally {
      if (!controle.signal.aborted) setProcessandoNotaFiscal(false);
    }
  }

  function editarGasto(gasto: Gasto) {
    setGastoEditando(gasto);
    const valorFormatado = gasto.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    setValorGasto(valorFormatado);
    setNovoGasto({ descricao: gasto.descricao, categoria: gasto.categoria,
      metodoPagamento: gasto.metodoPagamento === "REEMBOLSO" ? "PIX" : gasto.metodoPagamento,
      etapa: gasto.etapa, valor: valorFormatado, dtGasto: gasto.dtGasto,
      funcionarioId: String(gasto.funcionario.id), reembolsoFuncionario: gasto.metodoPagamento === "REEMBOLSO" });
    setModalGastoAberto(true);
  }

  async function excluirGasto(gasto: Gasto) {
    if (!podeDeletarGasto || excluindoGastoId || !await confirm(`Excluir o gasto “${gasto.descricao}”? Gastos com pagamentos não podem ser excluídos.`)) return;
    setExcluindoGastoId(gasto.id);
    try { await gastoService.deletar(gasto.id); setRevisaoFinanceira((r) => r + 1); toast.success("Gasto excluído"); }
    catch (e) { toast.error(erroApi(e, "Não foi possível excluir o gasto")); }
    finally { setExcluindoGastoId(null); }
  }

  async function restaurarVersaoGasto(entrada: EntradaHistorico): Promise<boolean> {
    if (!podeAlterarGasto) return false;
    const versao = entrada.versao ? `versão ${entrada.versao} (${formatarQuando(entrada.criadoEm)})` : `versão de ${formatarQuando(entrada.criadoEm)}`;
    const mensagem = `Voltar o gasto “${entrada.gastoDescricao}” para a ${versao}? Os dados atuais serão substituídos; a volta vira uma nova versão no histórico e nada é apagado.`;
    if (!await confirm(mensagem)) return false;
    try {
      await historicoGastoService.restaurar(entrada.gastoId, entrada.id);
      setRevisaoFinanceira((r) => r + 1);
      toast.success("Gasto restaurado");
      return true;
    } catch (e) {
      toast.error(erroApi(e, "Não foi possível restaurar o gasto"));
      return false;
    }
  }

  /** Selo nos gastos já editados: mostra a versão e abre o histórico do gasto. */
  function renderizarSeloEdicao(gasto: Gasto) {
    const edicoes = gasto.edicoes;
    if (!edicoes?.quantidade) return null;
    const vezes = edicoes.quantidade === 1 ? "1 vez" : `${edicoes.quantidade} vezes`;
    const ultima = `Última edição por ${edicoes.ultimaPor} em ${formatarQuando(edicoes.ultimaEm)}`;
    return (
      <button
        type="button"
        className={styles.seloEditado}
        title={`Versão ${edicoes.versaoAtual}. ${ultima}. Clique para ver o histórico.`}
        aria-label={`Editado ${vezes}, versão ${edicoes.versaoAtual}. ${ultima}. Ver histórico do gasto`}
        onClick={() => setHistoricoGasto(gasto)}
      >
        <History size={12} aria-hidden="true" />
        Editado{edicoes.quantidade > 1 ? ` ${edicoes.quantidade}×` : ""}
      </button>
    );
  }

  function renderizarAcoesGasto(gasto: Gasto) {
    return <div className={styles.acoesGasto}>
      <button className={styles.botaoIcone} type="button" aria-label="Histórico de edições do gasto" title="Histórico de edições" onClick={() => setHistoricoGasto(gasto)}>
        <History size={15} aria-hidden="true" />
      </button>
      {podeAlterarGasto && (
        <button className={styles.botaoIcone} type="button" aria-label="Editar gasto" title="Editar gasto" onClick={() => editarGasto(gasto)}>
          <Pencil size={15} aria-hidden="true" />
        </button>
      )}
      {podeExcluirGasto && (
        <button
          className={`${styles.botaoIcone} ${styles.botaoIconePerigo}`}
          type="button"
          aria-label="Excluir gasto"
          title={excluindoGastoId === gasto.id ? "Excluindo..." : "Excluir gasto"}
          aria-busy={excluindoGastoId === gasto.id}
          disabled={excluindoGastoId !== null}
          onClick={() => void excluirGasto(gasto)}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      )}
    </div>;
  }

  function irParaPaginaAnterior() {
    setPaginaAtual(Math.max(1, paginaVisivel - 1));
  }

  function irParaProximaPagina() {
    setPaginaAtual(Math.min(totalPaginas, paginaVisivel + 1));
  }

  function irParaPagina(pagina: number) {
    setPaginaAtual(pagina);
  }

  async function deletarObra() {
    if (!obra) return;

    try {
      setDeletandoObra(true);
      await obraService.deletar(obra.id);
      toast.success("Obra excluída com sucesso");
      navegar("/home");
    } catch (error) {
      logger.erro("Erro ao deletar obra", error);
      const erroTratado = tratarErroApi(error, "Não foi possível excluir a obra");
      if (erroTratado.status === 409) {
        setModalDeleteAberto(false);
      }
      toast.error(erroTratado.mensagem);
    } finally {
      setDeletandoObra(false);
    }
  }

  function renderizarReembolso(gasto: Gasto) {
    if (gasto.metodoPagamento !== "REEMBOLSO") {
      return (
        <span className={styles.semReembolso} title="Não é reembolso">
          <span aria-hidden="true">—</span>
          <span className={styles.textoOculto}>Não</span>
        </span>
      );
    }

    const status = gasto.statusReembolso ? STATUS_REEMBOLSO[gasto.statusReembolso] : null;
    return (
      <div className={styles.celulaReembolso}>
        {status && <span className={`${styles.statusBadge} ${status.classe}`}>{status.rotulo}</span>}
        {!!gasto.saldoPendente && gasto.saldoPendente > 0 && <small>Falta {formatarMoeda(gasto.saldoPendente)}</small>}
        <button
          type="button"
          className={`${styles.botaoSecundario} ${styles.botaoCompacto}`}
          onClick={() => setGastoReembolso(gasto)}
          title="Consultar parcelas e saldo do reembolso"
        >
          {podeRegistrarPagamento ? "Pagamentos / Registrar" : "Ver pagamentos"}
        </button>
      </div>
    );
  }

  if (carregando) {
    return (
      <div className={styles.pagina}>
        <div style={{ textAlign: "center", padding: "2rem" }}>Carregando...</div>
      </div>
    );
  }

  if (!obra) {
    return (
      <div className={styles.pagina}>
        <div style={{ textAlign: "center", padding: "2rem" }}>Obra não encontrada.</div>
      </div>
    );
  }

  return (
    <div className={styles.pagina}>
      {gastoReembolso && <ReembolsoModal key={gastoReembolso.id} gasto={gastoReembolso} onFechar={() => setGastoReembolso(null)} onAtualizado={() => setRevisaoFinanceira((r) => r + 1)} />}
      <ControlePresenca
        aberto={controlePresencaAberto}
        onFechar={() => setControlePresencaAberto(false)}
        obraId={obra.id}
        obraTitulo={obra.titulo}
      />

      {modalEdicaoAberto && (
        <div className={styles.modalOverlay} onClick={fecharModalEdicao}>
          <form className={styles.modalGasto} onSubmit={salvarEdicaoObra} onClick={(evento) => evento.stopPropagation()}>
            <header className={styles.modalHeader}>
              <div>
                <h2>Editar obra</h2>
                <p>{obra.titulo}</p>
              </div>
              <button type="button" className={styles.botaoFecharModal} onClick={fecharModalEdicao} aria-label="Fechar modal de edição">
                <X size={20} />
              </button>
            </header>

            <div className={styles.modalGrid}>
              <label>
                Título
                <input value={edicaoObra.titulo} onChange={(evento) => atualizarEdicaoObra("titulo", evento.target.value)} required minLength={5} maxLength={150} />
              </label>
              {admin && (
                <label>
                  Orçamento
                  <input value={orcamentoEditavel} onChange={(e) => setOrcamentoEditavel(e.target.value)} required inputMode="decimal" maxLength={20} />
                </label>
              )}
              <label>
                Status
                <select value={edicaoObra.status} onChange={(evento) => atualizarEdicaoObra("status", evento.target.value)}>
                  <option value="EM_ANDAMENTO">Em andamento</option>
                  <option value="CONCLUIDA">Concluída</option>
                  <option value="PLANEJADA">Planejada</option>
                  <option value="CANCELADA">Cancelada</option>
                </select>
              </label>
              <label>
                Início
                <input type="date" value={edicaoObra.dtInicio} onChange={(evento) => atualizarEdicaoObra("dtInicio", evento.target.value)} required />
              </label>
              <label>
                Término previsto
                <input type="date" value={edicaoObra.dtTerminoPrevisto} onChange={(evento) => atualizarEdicaoObra("dtTerminoPrevisto", evento.target.value)} required />
              </label>
              <div className={styles.notaFiscalBox}>
                <div>
                  <strong>Foto da obra</strong>
                  <span>
                    {fotoObraArquivo
                      ? fotoObraArquivo.name
                      : removerFotoObra || !obra.fotoUrl
                        ? "Sem foto: a imagem padrão será exibida."
                        : "A foto atual será mantida."}
                  </span>
                </div>
                <label className={styles.botaoUploadNota}>
                  <Upload size={16} />
                  Escolher foto
                  <input type="file" accept={TIPOS_FOTO_ACEITOS} onChange={(evento) => selecionarFotoObra(evento.target.files?.[0] ?? null)} />
                </label>
                {(fotoObraArquivo || (obra.fotoUrl && !removerFotoObra)) && (
                  <button
                    type="button"
                    className={styles.botaoProcessarNota}
                    onClick={() => { setFotoObraArquivo(null); setRemoverFotoObra(Boolean(obra.fotoUrl)); }}
                  >
                    Usar imagem padrão
                  </button>
                )}
              </div>
            </div>

            <footer className={styles.modalFooter}>
              <button type="button" className={styles.botaoSecundario} onClick={fecharModalEdicao}>Cancelar</button>
              <button type="submit" className={styles.botaoPrimario} disabled={salvandoObra}>
                {salvandoObra ? "Salvando..." : "Salvar obra"}
              </button>
            </footer>
          </form>
        </div>
      )}

      {modalGastoAberto && (
        <div className={styles.modalOverlay} onClick={fecharModalGasto}>
          <form className={styles.modalGasto} onSubmit={cadastrarGasto} onClick={(evento) => evento.stopPropagation()}>
            <header className={styles.modalHeader}>
              <div>
                <h2>{gastoEditando ? "Editar gasto" : "Adicionar gasto"}</h2>
                <p>{obra.titulo}</p>
              </div>
              <button type="button" className={styles.botaoFecharModal} onClick={fecharModalGasto} aria-label="Fechar modal de gasto">
                <X size={20} />
              </button>
            </header>

            <div className={styles.modalGrid}>
              <div className={styles.notaFiscalBox}>
                <div>
                  <strong>Nota fiscal</strong>
                  <span>
                    {notaFiscalArquivo
                      ? notaFiscalArquivo.name
                      : gastoEditando
                        ? "Para anexar mais uma nota a este gasto, escolha o arquivo. Cada nota pertence a um único gasto."
                        : "Selecione uma imagem ou PDF. A nota fica anexada ao gasto e pode preencher os campos automaticamente."}
                  </span>
                  {mensagemNotaFiscal && <small>{mensagemNotaFiscal}</small>}
                </div>
                <label className={styles.botaoUploadNota}>
                  <Upload size={16} />
                  Escolher arquivo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/bmp,image/tiff,image/webp,application/pdf"
                    onChange={(evento) => selecionarNotaFiscal(evento.target.files?.[0] ?? null)}
                  />
                </label>
                <button
                  type="button"
                  className={styles.botaoProcessarNota}
                  onClick={processarNotaFiscal}
                  disabled={!notaFiscalArquivo || processandoNotaFiscal}
                >
                  {processandoNotaFiscal ? "Lendo nota..." : "Extrair campos"}
                </button>
                {gastoEditando && <NotasFiscaisGasto gastoId={gastoEditando.id} podeExcluir={admin} />}
              </div>

              <label>
                Descrição
                <input value={novoGasto.descricao} onChange={(evento) => atualizarNovoGasto("descricao", evento.target.value)} required maxLength={255} placeholder="Ex.: Compra de cimento" />
              </label>
              <label>
                Valor
                <input value={valorGasto} onChange={(e) => { setValorGasto(e.target.value); atualizarNovoGasto("valor", e.target.value); }} required inputMode="decimal" placeholder="0,00" maxLength={20} />
              </label>
              <label>
                Responsável
                <select value={novoGasto.funcionarioId} onChange={(evento) => atualizarNovoGasto("funcionarioId", evento.target.value)} required>
                  <option value="" disabled>Selecione</option>
                  {gastoEditando && !alocacoes.some((a) => a.funcionario.id === gastoEditando.funcionario.id) && <option value={gastoEditando.funcionario.id}>{gastoEditando.funcionario.nome}</option>}
                  {alocacoes.map((alocacao) => (
                    <option key={alocacao.id} value={alocacao.funcionario.id}>
                      {alocacao.funcionario.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Categoria
                <select value={novoGasto.categoria} onChange={(evento) => atualizarNovoGasto("categoria", evento.target.value)}>
                  <option value="MATERIAL">Material</option>
                  <option value="MAO_DE_OBRA">Mão de obra</option>
                  <option value="TRANSPORTE">Transporte</option>
                  <option value="EQUIPAMENTO">Equipamento</option>
                  <option value="IMPREVISTO">Imprevisto</option>
                </select>
              </label>
              <label>
                Método de pagamento
                <select value={novoGasto.metodoPagamento} onChange={(evento) => atualizarNovoGasto("metodoPagamento", evento.target.value)}>
                  <option value="PIX">Pix</option>
                  <option value="CARTAO_CREDITO">Cartão de crédito</option>
                  <option value="CARTAO_DEBITO">Cartão de débito</option>
                  <option value="DINHEIRO">Dinheiro</option>
                </select>
              </label>
              <label className={styles.checkboxLinha}>
                <input
                  type="checkbox"
                  checked={novoGasto.reembolsoFuncionario}
                  onChange={(evento) => atualizarNovoGasto("reembolsoFuncionario", evento.target.checked)}
                />
                <span>
                  Reembolso ao funcionário
                  <small>Use quando o funcionário pagou com cartão, Pix ou dinheiro pessoal.</small>
                </span>
              </label>
              <label>
                Etapa
                <select value={novoGasto.etapa} onChange={(evento) => atualizarNovoGasto("etapa", evento.target.value)}>
                  <option value="ETAPA 1">Etapa 1</option>
                  <option value="ETAPA 2">Etapa 2</option>
                </select>
              </label>
              <label>
                Data
                <input type="date" value={novoGasto.dtGasto} max={hoje} onChange={(evento) => atualizarNovoGasto("dtGasto", evento.target.value)} required />
              </label>
            </div>

            <footer className={styles.modalFooter}>
              <button type="button" className={styles.botaoSecundario} onClick={fecharModalGasto}>Cancelar</button>
              <button type="submit" className={styles.botaoPrimario} disabled={salvandoGasto || processandoNotaFiscal || (!gastoEditando && alocacoes.length === 0)}>
                {salvandoGasto ? "Salvando..." : "Salvar gasto"}
              </button>
            </footer>
          </form>
        </div>
      )}

      {modalDeleteAberto && (
        <div className={styles.modalOverlay} onClick={() => setModalDeleteAberto(false)}>
          <div className={styles.modalGasto} onClick={(evento) => evento.stopPropagation()}>
            <header className={styles.modalHeader}>
              <div>
                <h2>Excluir obra</h2>
                <p>{obra.titulo}</p>
              </div>
              <button type="button" className={styles.botaoFecharModal} onClick={() => setModalDeleteAberto(false)} aria-label="Fechar modal de exclusão">
                <X size={20} />
              </button>
            </header>
            <div className={styles.modalGrid}>
              <p className={styles.textoModal}>
                Tem certeza que deseja excluir esta obra? Esta ação é irreversível e todos os dados associados (gastos, alocações, presenças) serão permanentemente removidos.
              </p>
            </div>
            <footer className={styles.modalFooter}>
              <button type="button" className={styles.botaoSecundario} onClick={() => setModalDeleteAberto(false)}>Cancelar</button>
              <button type="button" className={styles.botaoPerigo} onClick={deletarObra} disabled={deletandoObra}>
                {deletandoObra ? "Excluindo..." : "Confirmar exclusão"}
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Cabeçalho */}
      <div className={styles.cabecalho}>
        <div className={styles.cabecalhoEsquerda}></div>
        <div className={styles.cabecalhoAcoes}>
          {podeRegistrarPresenca && (
            <button
              type="button"
              className={styles.botaoSecundario}
              onClick={() => setControlePresencaAberto(true)}
            >
              Controle de presença
            </button>
          )}
          {podeCriarGasto && (
            <button type="button" className={styles.botaoPrimario} onClick={() => {
              setGastoEditando(null);
              const padrao = { descricao: "", categoria: "MATERIAL", metodoPagamento: "PIX", etapa: "ETAPA 1", valor: "", dtGasto: dataHoje(), funcionarioId: String(alocacoes[0]?.funcionario.id ?? ""), reembolsoFuncionario: false };
              let salvo: Partial<typeof padrao> = {};
              try { salvo = chaveRascunho ? JSON.parse(sessionStorage.getItem(chaveRascunho) ?? "{}") : {}; } catch { salvo = {}; }
              setNovoGasto({ ...padrao, ...salvo });
              setValorGasto(salvo.valor ?? "");
              setModalGastoAberto(true);
            }}>
              <Plus size={16} />
              Adicionar gasto
            </button>
          )}
        </div>
      </div>

      {/* Card da obra */}
      <div className={styles.cardObra}>
        <div className={styles.cardObraImagem}>
          <ImagemComPadrao src={obra.fotoUrl} padrao={IMAGEM_OBRA_PADRAO} alt={obra.titulo} />
        </div>
        <div className={styles.cardObraInformacoes}>
          <div className={styles.badgeStatus}>
            <span className={styles.badgePonto} />
            {obra.status.replace("_", " ")}
          </div>
          <div className={styles.cardObraTitulo}>
            <h1>{obra.titulo}</h1>
            <div className={styles.cardObraAcoes}>
              {podeEditarObra && (
                <button className={styles.botaoEditar} onClick={() => setModalEdicaoAberto(true)} aria-label="Editar obra">
                  <Pencil size={16} />
                </button>
              )}
              {podeDeletarObra && (
                <button className={styles.botaoDeletar} onClick={() => setModalDeleteAberto(true)} aria-label="Excluir obra">
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          </div>
          <div className={styles.cardObraData}>
            <Calendar size={14} />
            <span>
              {formatarData(obra.dtInicio)} - {formatarData(obra.dtTerminoPrevisto)}
            </span>
          </div>

          <div className={styles.equipeRotulo}>EQUIPE RESPONSÁVEL</div>
          <div className={styles.equipe}>
            {alocacoes.length > 0 ? (
              alocacoes.map((alocacao) => (
                <div key={alocacao.id} className={styles.membroCard}>
                  <div className={styles.membroAvatar} aria-hidden="true">
                    {getIniciais(alocacao.funcionario.nome)}
                  </div>
                  <div className={styles.membroInformacoes}>
                    <span className={styles.membroNome}>{alocacao.funcionario.nome}</span>
                    <span className={styles.membroCargo}>
                      {cargoLabel(alocacao.cargo)}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <p className={styles.equipeVazia}>Nenhum funcionário alocado</p>
            )}
            {podeVisualizarAlocacoes && (
              <button
                type="button"
                className={styles.botaoAdicionarMembro}
                onClick={() => navegar(`/obras/${obra.id}/alocacoes`)}
                aria-label="Gerenciar equipe da obra"
                title="Gerenciar equipe da obra"
              >
                <Plus size={18} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Cards de métricas */}
      {admin && <FinanceiroObra key={obra.id} obraId={obra.id} orcamento={obra.orcamento} revisao={revisaoFinanceira} />}
      <div className={styles.metricas}>
        <div className={styles.metricaCard}>
          <span className={styles.metricaRotulo}>DIAS PARA ENTREGA</span>
          <span className={styles.metricaValor}>{calcularDiasRestantes()} Dias</span>
          <div className={styles.metricaSubtitulo}>
            <CalendarDays size={13} />
            <span>Entrega prevista: {formatarData(obra.dtTerminoPrevisto)}</span>
          </div>
        </div>

      </div>

      {/* Seção financeiro */}
      {podeVisualizarGastos && <>
      <ResumoReembolsos key={obra.id} obraId={obra.id} revisao={revisaoFinanceira} />
      <div className={styles.secaoFinanceiro} id="gastos">
        <div className={styles.financeiroTopo}>
          <div className={styles.financeiroCabecalho}>
            <div>
              <h2 className={styles.financeiroTitulo}>Gastos</h2>
              {!carregandoGastos && !erroGastos && (
                <span className={styles.financeiroContador}>
                  {totalGastos} {totalGastos === 1 ? "lançamento" : "lançamentos"}
                </span>
              )}
            </div>
            {admin && (
              <button type="button" className={styles.botaoSecundario} onClick={() => navegar(`/obras/detalhamento/${obra.id}/financeiro`)}>
                Ver estatísticas
              </button>
            )}
            <button type="button" className={styles.botaoSecundario} onClick={() => setHistoricoGasto(null)}>
              Histórico de edições
            </button>
            {podeGerarRelatorio && (
              <button type="button" className={styles.botaoSecundario} onClick={() => setModalExportacaoAberto(true)}>
                Exportar
              </button>
            )}
          </div>
          <div className={styles.toolbar} role="group" aria-label="Filtros de gastos">
            <label className={`${styles.campoFiltro} ${styles.campoBusca}`}>
              <span className={styles.rotuloFiltro}>Buscar</span>
              <span className={styles.buscaControle}>
                <Search size={15} className={styles.iconeBusca} aria-hidden="true" />
                <input
                  type="text"
                  placeholder="Buscar lançamentos..."
                  aria-label="Buscar lançamentos"
                  className={styles.inputBusca}
                  value={buscaFinanceira}
                  onChange={(evento) => setBuscaFinanceira(evento.target.value)}
                />
              </span>
            </label>
            <div className={styles.campoFiltro}>
              <span className={styles.rotuloFiltro} aria-hidden="true">Ordenar por</span>
              <div className={styles.segmentado} role="group" aria-label="Ordenar por">
                {([
                  { valor: "valor", rotulo: "Valor" },
                  { valor: "alfabetica", rotulo: "Alfabética" },
                  { valor: "data", rotulo: "Data" },
                ] as const).map((opcao) => (
                  <button
                    key={opcao.valor}
                    type="button"
                    className={`${styles.segmento} ${ordemFinanceira === opcao.valor ? styles.segmentoAtivo : ""}`}
                    aria-pressed={ordemFinanceira === opcao.valor}
                    onClick={() => setOrdemFinanceira(opcao.valor)}
                  >
                    {opcao.rotulo}
                  </button>
                ))}
              </div>
            </div>
            <label className={styles.campoFiltro}>
              <span className={styles.rotuloFiltro}>Pagamento</span>
              <select className={styles.inputFiltro} aria-label="Pagamento" value={filtroMetodoPagamento} onChange={(evento) => setFiltroMetodoPagamento(evento.target.value)}>
                <option value="TODOS">Todos os pagamentos</option>
                {FILTROS_PAGAMENTO.map((metodo) => (
                  <option key={metodo.value} value={metodo.value}>{metodo.label}</option>
                ))}
                {filtroMetodoPagamento !== "TODOS" && !FILTROS_PAGAMENTO.some((metodo) => metodo.value === filtroMetodoPagamento) && (
                  <option value={filtroMetodoPagamento}>{metodoPagamentoLabel(filtroMetodoPagamento)}</option>
                )}
              </select>
            </label>
            <label className={styles.campoFiltro}>
              <span className={styles.rotuloFiltro}>Pessoa</span>
              <select className={styles.inputFiltro} aria-label="Pessoa" value={filtroPessoa} onChange={(e) => setFiltroPessoa(e.target.value)}>
                <option value="">Todas as pessoas</option>
                {pessoasObra.map((pessoa) => <option key={pessoa.id} value={pessoa.id}>{pessoa.nome}</option>)}
              </select>
            </label>
            <label className={styles.campoFiltro}>
              <span className={styles.rotuloFiltro}>Status do reembolso</span>
              <select className={styles.inputFiltro} aria-label="Status do reembolso" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value as StatusReembolso | "")}>
                <option value="">Todos os status</option>
                <option value="PENDENTE">Pendente</option><option value="PARCIAL">Parcial</option><option value="PAGO">Pago</option>
              </select>
            </label>
            <label className={styles.campoFiltro}>
              <span className={styles.rotuloFiltro}>Edições</span>
              <select className={styles.inputFiltro} aria-label="Edições" value={filtroEditados ? "editados" : ""} onChange={(e) => setFiltroEditados(e.target.value === "editados")}>
                <option value="">Todos os gastos</option>
                <option value="editados">Só os editados</option>
              </select>
            </label>
            <div className={`${styles.campoFiltro} ${styles.campoPeriodo}`}>
              <span className={styles.rotuloFiltro} aria-hidden="true">Período</span>
              <PeriodoFiltro value={periodoFinanceiro} onChange={setPeriodoFinanceiro} segmentado />
            </div>
          </div>
          {(vindoDoPainel || filtroCategoria || filtroEditados) && (
            <div className={styles.avisoFiltros}>
              {vindoDoPainel && <span>Mostrando os gastos escolhidos no painel da obra.</span>}
              {filtroCategoria && (
                <span className={styles.chipFiltro}>
                  Categoria: {nomeCategoria(filtroCategoria)}
                  <button type="button" aria-label="Remover filtro de categoria" onClick={() => setFiltroCategoria("")}>
                    <X size={14} />
                  </button>
                </span>
              )}
              {filtroEditados && (
                <span className={styles.chipFiltro}>
                  Só gastos editados
                  <button type="button" aria-label="Remover filtro de gastos editados" onClick={() => setFiltroEditados(false)}>
                    <X size={14} />
                  </button>
                </span>
              )}
              <button type="button" className={styles.limparFiltros} onClick={limparFiltrosGastos}>Limpar filtros</button>
            </div>
          )}
          {periodoEdicao?.definido && (
            <p role="note" className={`${styles.avisoPeriodo} ${periodoEdicao.aberto ? "" : styles.avisoPeriodoFechado}`}>
              <CalendarClock size={16} aria-hidden="true" />
              <span>
                {periodoEdicao.aberto
                  ? `Edição de gastos liberada ${descreverPeriodo(periodoEdicao)}.`
                  : `Edição de gastos fechada (período: ${descreverPeriodo(periodoEdicao)}).`}
                {!periodoEdicao.aberto && (admin
                  ? " Como administrador, você ainda pode alterar."
                  : " Só o administrador pode alterar ou excluir gastos desta obra; lançar gastos novos continua liberado.")}
              </span>
              {admin && (
                <button type="button" className={styles.limparFiltros} onClick={() => navegar(`/obras/detalhamento/${obra.id}/financeiro#edicoes`)}>
                  Alterar período
                </button>
              )}
            </p>
          )}
        </div>

        {/* Tabela */}
        {carregandoGastos && <p role="status" className={styles.estadoLista}>Carregando gastos...</p>}
        {erroGastos && <p role="alert" className={styles.mensagemErro}>{erroGastos}</p>}
        {!carregandoGastos && !erroGastos &&
        <div className={styles.tabelaWrapper}>
          <Responsive max="md">
            <ul className={styles.listaCards}>
              {gastosExibidos.length > 0 ? (
                gastosExibidos.map((gasto) => (
                  <li key={gasto.id} className={styles.itemCard}>
                    <div className={styles.itemCardTopo}>
                      <span className={styles.descricao}>
                        {gasto.descricao}
                        {renderizarSeloEdicao(gasto)}
                      </span>
                      <span className={styles.celulaValor}>
                        {formatarMoeda(gasto.valor)}
                      </span>
                    </div>
                    <div className={styles.itemCardTopo}>
                      <div className={styles.celulaFuncionario}>
                        <div className={styles.avatarPequeno} aria-hidden="true">
                          {getIniciais(gasto.funcionario.nome)}
                        </div>
                        {gasto.funcionario.nome}
                      </div>
                      <span className={styles.itemCardData}>{formatarData(gasto.dtGasto)}</span>
                    </div>
                    <dl className={styles.itemCardDetalhes}>
                      <div>
                        <dt>Tipo</dt>
                        <dd className={gasto.metodoPagamento === "REEMBOLSO" ? styles.metodoReembolso : undefined}>
                          {metodoPagamentoLabel(gasto.metodoPagamento)}
                        </dd>
                      </div>
                      <div>
                        <dt>Reembolso</dt>
                        <dd>{renderizarReembolso(gasto)}</dd>
                      </div>
                      <div>
                        <dt>Etapa</dt>
                        <dd>{gasto.etapa || "-"}</dd>
                      </div>
                      <div>
                        <dt>Material</dt>
                        <dd>{gasto.categoria || "-"}</dd>
                      </div>
                    </dl>
                    {renderizarAcoesGasto(gasto)}
                    <NotasFiscaisGasto gastoId={gasto.id} podeExcluir={admin} />
                  </li>
                ))
              ) : (
                <li className={styles.itemCardVazio}>
                  {buscaFinanceira ? "Nenhum lançamento encontrado para a busca." : "Nenhum gasto registrado para esta obra."}
                </li>
              )}
            </ul>
          </Responsive>

          <Responsive min="lg">
          <div className={styles.tabelaScroll}>
          <table className={styles.tabela}>
            <thead>
              <tr>
                <th>VALOR</th>
                <th>FUNCIONÁRIO</th>
                <th>TIPO</th>
                <th>REEMBOLSO</th>
                <th>DESCRIÇÃO</th>
                <th>ETAPA</th>
                <th>MATERIAL</th>
                <th>DATA</th>
                <th>NOTA</th>
                <th>AÇÕES</th>
              </tr>
            </thead>
            <tbody>
              {gastosExibidos.length > 0 ? (
                gastosExibidos.map((gasto) => (
                  <tr key={gasto.id}>
                    <td>
                      <span className={styles.celulaValor}>
                        {formatarMoeda(gasto.valor)}
                      </span>
                    </td>
                    <td>
                      <div className={styles.celulaFuncionario}>
                        <div className={styles.avatarPequeno} aria-hidden="true">
                          {getIniciais(gasto.funcionario.nome)}
                        </div>
                        {gasto.funcionario.nome}
                      </div>
                    </td>
                    <td>
                      <span className={gasto.metodoPagamento === "REEMBOLSO" ? styles.metodoReembolso : undefined}>
                        {metodoPagamentoLabel(gasto.metodoPagamento)}
                      </span>
                    </td>
                    <td>{renderizarReembolso(gasto)}</td>
                    <td>
                      <span className={styles.descricao}>{gasto.descricao}</span>
                      {renderizarSeloEdicao(gasto)}
                    </td>
                    <td>{gasto.etapa || "-"}</td>
                    <td>{gasto.categoria || "-"}</td>
                    <td>{formatarData(gasto.dtGasto)}</td>
                    <td><NotasFiscaisGasto gastoId={gasto.id} podeExcluir={admin} vazio={<span className={styles.semReembolso} title="Sem nota fiscal">—</span>} /></td>
                    <td>{renderizarAcoesGasto(gasto)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={10} className={styles.estadoLista}>
                    {buscaFinanceira ? "Nenhum lançamento encontrado para a busca." : "Nenhum gasto registrado para esta obra."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
          </Responsive>

          {/* Paginação */}
          <div className={styles.paginacao}>
            <span className={styles.paginacaoInfo}>
              Mostrando {gastosExibidos.length} de {totalGastos} lançamentos
            </span>
            <div className={styles.paginacaoBotoes}>
              <button
                type="button"
                className={styles.botaoPaginacao}
                onClick={irParaPaginaAnterior}
                disabled={paginaVisivel === 1}
                aria-label="Página anterior"
              >
                <ChevronLeft size={16} />
              </button>
              {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((numeroPagina) => (
                <button
                  key={numeroPagina}
                  type="button"
                  className={`${styles.botaoPaginacao} ${paginaVisivel === numeroPagina ? styles.botaoPaginacaoAtivo : ""}`}
                  aria-current={paginaVisivel === numeroPagina ? "page" : undefined}
                  onClick={() => irParaPagina(numeroPagina)}
                >
                  {numeroPagina}
                </button>
              ))}
              <button
                type="button"
                className={styles.botaoPaginacao}
                onClick={irParaProximaPagina}
                disabled={paginaVisivel === totalPaginas || totalPaginas === 0}
                aria-label="Próxima página"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>}
      </div>
      </>}
      {historicoGasto !== undefined && obra && podeVisualizarGastos && (
        <HistoricoGastosModal
          obraId={obra.id}
          gasto={historicoGasto ? { id: historicoGasto.id, descricao: historicoGasto.descricao } : null}
          onClose={() => setHistoricoGasto(undefined)}
          onRestaurar={podeAlterarGasto ? restaurarVersaoGasto : undefined}
        />
      )}
      {modalExportacaoAberto && obra && (
        <ExportarGastosModal
          obraId={obra.id}
          periodoInicial={(() => {
            const intervalo = resolverPeriodo(periodoFinanceiro);
            return { from: intervalo.from ?? "", to: intervalo.to ?? "" };
          })()}
          funcionarioId={filtroPessoa ? Number(filtroPessoa) : undefined}
          metodoPagamento={filtroMetodoPagamento === "TODOS" ? undefined : filtroMetodoPagamento}
          categoria={filtroCategoria || undefined}
          statusReembolso={filtroStatus || undefined}
          onClose={() => setModalExportacaoAberto(false)}
        />
      )}
    </div>
  );
}
