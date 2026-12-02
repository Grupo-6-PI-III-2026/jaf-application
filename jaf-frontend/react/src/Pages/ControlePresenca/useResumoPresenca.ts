import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  presencaService,
  type DiaPresenca,
  type RegistroPresenca,
  type ResumoPresenca,
} from "../../Service/Presencas/presencaService";
import { erroApi } from "../../Utils/financeiro";
import { statusSemRegistro } from "./presencaUtils";

interface Estado {
  chave: string;
  resumo: ResumoPresenca | null;
  erro: string;
}

/**
 * Quadro de presença da obra no intervalo, com gravação otimista.
 * As gravações vão em fila (a ordem dos cliques é a ordem no servidor) e, quando a fila esvazia,
 * o quadro é recarregado em silêncio para refletir o que o servidor de fato gravou.
 */
export function useResumoPresenca(obraId: number | null | undefined, from: string, to: string) {
  const chave = obraId && from && to ? `${obraId}|${from}|${to}` : "";
  const [estado, setEstado] = useState<Estado | null>(null);
  const [versao, setVersao] = useState(0);
  const ultimaBusca = useRef(0);
  const gravacoesPendentes = useRef(0);
  const fila = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!obraId || !chave) return;
    const busca = ++ultimaBusca.current;
    presencaService
      .resumo(obraId, from, to)
      .then((resumo) => {
        // Descarta respostas antigas e não sobrescreve o otimista enquanto há gravação em andamento.
        if (busca === ultimaBusca.current && gravacoesPendentes.current === 0) setEstado({ chave, resumo, erro: "" });
      })
      .catch((erro) => {
        if (busca !== ultimaBusca.current) return;
        setEstado((atual) =>
          atual?.chave === chave && atual.resumo
            ? atual // recarga silenciosa falhou: mantém o que está na tela
            : { chave, resumo: null, erro: erroApi(erro, "Não foi possível carregar as presenças.") },
        );
      });
  }, [obraId, from, to, chave, versao]);

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  const alterarDias = useCallback((alterar: (funcionarioId: number, dia: DiaPresenca) => DiaPresenca) => {
    setEstado((atual) =>
      atual?.resumo
        ? {
            ...atual,
            resumo: {
              ...atual.resumo,
              colaboradores: atual.resumo.colaboradores.map((c) => ({
                ...c,
                dias: c.dias.map((dia) => alterar(c.funcionarioId, dia)),
              })),
            },
          }
        : atual,
    );
  }, []);

  const gravar = useCallback(
    async (otimista: () => void, chamada: () => Promise<void>, mensagemErro: string) => {
      gravacoesPendentes.current++;
      otimista();
      const execucao = fila.current.then(chamada);
      fila.current = execucao.catch(() => undefined);
      try {
        await execucao;
        return true;
      } catch (erro) {
        toast.error(erroApi(erro, mensagemErro));
        return false;
      } finally {
        gravacoesPendentes.current--;
        if (gravacoesPendentes.current === 0) recarregar();
      }
    },
    [recarregar],
  );

  const registrar = useCallback(
    (registros: RegistroPresenca[]) => {
      if (!obraId || registros.length === 0) return Promise.resolve(false);
      const porPessoaEDia = new Map(registros.map((r) => [`${r.funcionarioId}|${r.data}`, r.presente]));
      return gravar(
        () =>
          alterarDias((funcionarioId, dia) => {
            const presente = porPessoaEDia.get(`${funcionarioId}|${dia.data}`);
            return presente === undefined ? dia : { ...dia, status: presente ? "PRESENTE" : "AUSENTE" };
          }),
        () => presencaService.registrar(obraId, registros),
        "Não foi possível salvar a presença.",
      );
    },
    [obraId, gravar, alterarDias],
  );

  const limpar = useCallback(
    (presencaId: number) =>
      gravar(
        () =>
          alterarDias((_, dia) =>
            dia.presencaId === presencaId ? { ...dia, status: statusSemRegistro(dia.data), presencaId: null } : dia,
          ),
        () => presencaService.deletarPresenca(presencaId),
        "Não foi possível limpar o registro.",
      ),
    [gravar, alterarDias],
  );

  const atual = estado?.chave === chave ? estado : null;
  return {
    resumo: atual?.resumo ?? null,
    erro: atual?.erro ?? "",
    carregando: !!chave && !atual,
    recarregar,
    registrar,
    limpar,
  };
}
