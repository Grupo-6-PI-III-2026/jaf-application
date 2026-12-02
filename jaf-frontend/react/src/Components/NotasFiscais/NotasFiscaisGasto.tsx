import { useEffect, useState, type ReactNode } from "react";
import { FileText, Trash2 } from "lucide-react";
import { notaFiscalService, type NotaFiscal } from "../../Service/NotasFiscais/notaFiscalService";
import { tratarErroApi } from "../../Utils/erro";
import { useDialogs } from "../Feedback/DialogContext";
import styles from "./NotasFiscaisGasto.module.css";

interface NotasFiscaisGastoProps {
  gastoId: number;
  podeExcluir: boolean;
  /** O que mostrar quando o gasto não tem nota (padrão: nada). */
  vazio?: ReactNode;
}

export default function NotasFiscaisGasto({ gastoId, podeExcluir, vazio = null }: NotasFiscaisGastoProps) {
  const [notas, setNotas] = useState<NotaFiscal[]>([]);
  const [erro, setErro] = useState("");
  const [abrindoId, setAbrindoId] = useState<number | null>(null);
  const { confirm } = useDialogs();

  useEffect(() => {
    let ativo = true;
    notaFiscalService.listar(gastoId)
      .then((dados) => { if (ativo) setNotas(dados); })
      .catch((error: unknown) => { if (ativo) setErro(tratarErroApi(error, "Não foi possível carregar as notas fiscais.").mensagem); });
    return () => { ativo = false; };
  }, [gastoId]);

  async function abrir(nota: NotaFiscal) {
    // A aba é aberta antes do await para o navegador não bloqueá-la como pop-up.
    const aba = window.open("", "_blank");
    setAbrindoId(nota.id);
    try {
      const url = await notaFiscalService.obterUrl(nota.id);
      if (aba) {
        aba.opener = null;
        aba.location.href = url;
      } else {
        window.open(url, "_blank", "noopener");
      }
    } catch (error) {
      aba?.close();
      setErro(tratarErroApi(error, "Não foi possível abrir a nota fiscal.").mensagem);
    } finally {
      setAbrindoId(null);
    }
  }

  async function excluir(nota: NotaFiscal) {
    if (!await confirm(`Excluir a nota fiscal "${nota.nomeArquivo}"?`)) return;
    try {
      await notaFiscalService.deletar(nota.id);
      setNotas((atuais) => atuais.filter((atual) => atual.id !== nota.id));
    } catch (error) {
      setErro(tratarErroApi(error, "Não foi possível excluir a nota fiscal.").mensagem);
    }
  }

  if (!notas.length && !erro) return <>{vazio}</>;
  return (
    <div className={styles.container} aria-label={`Notas fiscais do gasto ${gastoId}`}>
      <span className={styles.titulo}><FileText size={14} /> Notas fiscais {notas.length > 0 && `(${notas.length})`}</span>
      {erro && <small className={styles.erro}>{erro}</small>}
      {notas.map((nota) => (
        <div className={styles.nota} key={nota.id}>
          <button
            type="button"
            className={styles.abrir}
            onClick={() => void abrir(nota)}
            disabled={abrindoId === nota.id}
            aria-busy={abrindoId === nota.id}
            title={`Abrir ${nota.nomeArquivo}`}
          >
            {nota.nomeArquivo}
          </button>
          {nota.numero && <small>Nº {nota.numero}</small>}
          {podeExcluir && (
            <button type="button" className={styles.excluir} onClick={() => excluir(nota)} aria-label={`Excluir ${nota.nomeArquivo}`}>
              <Trash2 size={13} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
