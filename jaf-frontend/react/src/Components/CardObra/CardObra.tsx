import { BarChart3, FileText, Pencil, Plus, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import styles from "./CardObra.module.css";
import { useAuthz } from "../../Hooks/useAuthz";
import ImagemComPadrao from "../ImagemComPadrao/ImagemComPadrao";
import { IMAGEM_OBRA_PADRAO } from "../../Constants/imagens";
import { statusObraLabel } from "../../Constants/statusObra";

type Props = {
  id?: number;
  nome: string;
  status: string;
  valor: number | null;
  /** URL temporária da foto; sem foto, usa a imagem padrão de obra. */
  imagem?: string | null;
  responsavelNome?: string;
  responsavelCargo?: string;
};

const formatarMoeda = (valor: number) =>
  valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

const getIniciais = (nome: string) => {
  const partes = nome.trim().split(/\s+/);
  return partes.length > 1
    ? `${partes[0][0]}${partes[1][0]}`.toUpperCase()
    : nome.substring(0, 2).toUpperCase();
};

export default function CardObra({ id, nome, status, valor, imagem, responsavelNome, responsavelCargo }: Props) {
  const navigate = useNavigate();
  const { can, isAdmin } = useAuthz();
  const admin = isAdmin;
  const podeEditarObra = admin && can("EDITAR_OBRA");
  const podeVisualizarAlocacoes = can("VISUALIZAR_ALOCACOES");
  const podeAlocar = can("CRIAR_ALOCACAO");
  const rotuloEquipe = podeAlocar ? "Alocar funcionário" : "Ver equipe da obra";

  return (
    <div className={styles.card}>

      {/* IMAGEM */}
      <div className={styles.imagemWrapper}>
        <ImagemComPadrao src={imagem} padrao={IMAGEM_OBRA_PADRAO} alt={nome} />
      </div>

      {/* CONTEÚDO */}
      <div className={styles.conteudo}>

        {/* TOPO */}
        <div className={styles.topo}>
          <span className={styles.status}>{statusObraLabel(status)}</span>

          {podeEditarObra && (
            <button
              className={styles.botaoEditar}
              onClick={() => navigate(id ? `/obras/detalhamento/${id}?editar=1` : "/obras/detalhamento?editar=1")}
              aria-label="Editar obra"
            >
              <Pencil size={16} />
            </button>
          )}
        </div>

        {/* TITULO */}
        <h2 className={styles.titulo}>{nome}</h2>

        {/* RESPONSÁVEL */}
        <div className={styles.responsavelBloco}>
          <span className={styles.label}>FUNCIONÁRIO RESPONSÁVEL</span>

          <div className={styles.responsavel}>
            <div className={styles.avatar}>{responsavelNome ? getIniciais(responsavelNome) : "--"}</div>
            <div>
              <span className={styles.nome}>{responsavelNome ?? "Sem responsável"}</span>
              <span className={styles.cargo}>{responsavelCargo ?? "Alocação pendente"}</span>
            </div>

            {podeVisualizarAlocacoes && (
              <button className={styles.botaoAdd} onClick={() => id && navigate(`/obras/${id}/alocacoes`)} aria-label={rotuloEquipe} title={rotuloEquipe}>
                {podeAlocar ? <Plus size={14} /> : <Users size={14} />}
              </button>
            )}
          </div>
        </div>

        {/* LINHA */}
        <div className={styles.divisor} />

        {/* RODAPÉ */}
        <div className={styles.rodape}>
          {admin && <div>
            <span className={styles.label}>TOTAL GASTO</span>
            <div className={styles.valor}>
              {valor === null ? "Total indisponível" : formatarMoeda(valor)}
            </div>
          </div>}

          <div className={styles.acoesCard}>
            <button className={styles.botaoDetalhes} onClick={() => navigate(id ? `/obras/detalhamento/${id}` : "/obras/detalhamento")}>
              <FileText size={15} />
              Detalhes
            </button>
            {admin && can("VISUALIZAR_GASTOS") && <button className={styles.botaoDashboard} onClick={() => navigate(id ? `/obras/detalhamento/${id}/financeiro` : "/obras/detalhamento")}>
              <BarChart3 size={15} />
              Dashboard
            </button>}
          </div>
        </div>

      </div>
    </div>
  );
}
