import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { financeiroService, type FinanceiroObra as Financeiro } from "../../Service/Financeiro/financeiroService";
import { erroApi, moeda } from "../../Utils/financeiro";
import { formatarValorOuTraco } from "../../Utils/dinheiro";
import { useCurrencyMask } from "../../Hooks/useCurrencyMask";
import styles from "./Financeiro.module.css";
import { useAuthz } from "../../Hooks/useAuthz";

export default function FinanceiroObra({ obraId, orcamento, revisao = 0, onSalvo }: { obraId: number; orcamento?: string; revisao?: number; onSalvo?: () => void }) {
  const [dados, setDados] = useState<Financeiro | null>(null);
  const { value: recebido, getNumericValue: getRecebidoValue, setValue: setRecebido } = useCurrencyMask();
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const geracao = useRef(0);
  const envioEmCurso = useRef(false);
  const { isAdmin } = useAuthz();
  const admin = isAdmin;

  useEffect(() => {
    geracao.current += 1;
    envioEmCurso.current = false;
    setSalvando(false);
    setCarregando(true);
    setDados(null);
    setRecebido("");
    setErro("");
    if (!admin) return;
    let ativo = true;
    financeiroService.buscar(obraId).then((valor) => {
      if (ativo) {
        setDados(valor);
        const recebidoFormatado = valor.totalRecebido.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        setRecebido(recebidoFormatado);
        setErro("");
      }
    }).catch((e: unknown) => { if (ativo) setErro(erroApi(e, "Não foi possível carregar o financeiro. Atualize a página para tentar novamente.")); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; geracao.current += 1; };
  }, [obraId, admin, revisao, setRecebido]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!admin || carregando || !dados || envioEmCurso.current) return;
    // A máscara só aceita dígitos (sem sinal e com duas casas); vazio é o único valor inválido.
    const valor = getRecebidoValue();
    if (valor === null) { toast.error("Informe um valor de zero ou mais (exemplo: 1.500,50)."); return; }
    envioEmCurso.current = true;
    const geracaoEnvio = geracao.current;
    setSalvando(true);
    try {
      const atualizado = await financeiroService.atualizar(obraId, valor);
      if (geracaoEnvio !== geracao.current) return;
      setDados(atualizado);
      const recebidoFormatado = atualizado.totalRecebido.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      setRecebido(recebidoFormatado);
      setErro("");
      toast.success("Total recebido atualizado");
      onSalvo?.();
    } catch (e) { if (geracaoEnvio === geracao.current) toast.error(erroApi(e, "Não foi possível atualizar o recebido")); }
    finally { if (geracaoEnvio === geracao.current) { envioEmCurso.current = false; setSalvando(false); } }
  }

  if (!admin) return null;
  return <section className={styles.painel} aria-label="Financeiro da obra">
    <h2>Financeiro da obra · Dono</h2>
    <p>O valor recebido é separado do orçamento. O saldo é o que foi recebido menos os gastos.</p>
    {carregando ? <p role="status">Carregando financeiro...</p> : erro ? <p role="alert" className={styles.erro}>{erro}</p> : dados && <>
      <dl className={styles.metricas}>
        <div><dt>Recebido acumulado</dt><dd>{moeda(dados.totalRecebido)}</dd></div>
        <div><dt>Total gasto</dt><dd>{moeda(dados.totalGasto)}</dd></div>
        <div><dt>Saldo dos recebimentos</dt><dd className={dados.saldo < 0 ? styles.negativo : undefined}>{moeda(dados.saldo)}</dd></div>
        {orcamento !== undefined && <div><dt>Orçamento planejado (separado)</dt><dd>{formatarValorOuTraco(orcamento)}</dd></div>}
      </dl>
      <form className={styles.form} onSubmit={salvar}>
        <label>Total recebido acumulado<input inputMode="decimal" value={recebido} onChange={(e) => setRecebido(e.target.value)} required disabled={salvando} maxLength={20} /></label>
        <p>Informe o total já recebido. A diferença para o valor atual fica registrada como ajuste no histórico de recebimentos.</p>
        <div><button className={styles.botaoPrimario} disabled={salvando}>{salvando ? "Salvando..." : "Salvar total recebido"}</button></div>
      </form>
    </>}
  </section>;
}
