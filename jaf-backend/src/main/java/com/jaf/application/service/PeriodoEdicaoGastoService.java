package com.jaf.application.service;

import com.jaf.application.dto.PeriodoEdicaoGastoResponse;
import com.jaf.application.exceptions.BadRequest;
import com.jaf.application.exceptions.Conflict;
import com.jaf.application.exceptions.NotFoundException;
import com.jaf.application.model.Obra;
import com.jaf.application.repository.ObraRepository;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

/**
 * Período de edição dos gastos de uma obra: fora dele, só o administrador altera ou exclui gastos.
 * Lançar gastos novos não depende do período.
 */
@Service
public class PeriodoEdicaoGastoService {
    private static final DateTimeFormatter DATA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final ObraRepository obras;
    private final AcessoObraService acesso;
    private final Clock relogio;

    public PeriodoEdicaoGastoService(ObraRepository obras, AcessoObraService acesso, @Nullable Clock businessClock) {
        this.obras = obras;
        this.acesso = acesso;
        this.relogio = businessClock != null ? businessClock : Clock.system(ZoneId.of("America/Sao_Paulo"));
    }

    @Transactional(readOnly = true)
    public PeriodoEdicaoGastoResponse consultar(Long obraId) {
        acesso.exigirObra(obraId);
        return situacao(buscar(obraId));
    }

    public PeriodoEdicaoGastoResponse situacao(Obra obra) {
        LocalDate hoje = LocalDate.now(relogio);
        LocalDate inicio = obra.getEdicaoGastosInicio();
        LocalDate fim = obra.getEdicaoGastosFim();
        boolean aberto = (inicio == null || !hoje.isBefore(inicio)) && (fim == null || !hoje.isAfter(fim));
        return new PeriodoEdicaoGastoResponse(inicio, fim, aberto, inicio != null || fim != null, hoje);
    }

    /** Só o administrador define o período. A mudança fica no log de auditoria. */
    @Transactional
    public PeriodoEdicaoGastoResponse definir(Long obraId, PeriodoEdicaoGastoResponse.Request pedido) {
        acesso.exigirAdmin();
        if (pedido.inicio() != null && pedido.fim() != null && pedido.inicio().isAfter(pedido.fim())) {
            throw new BadRequest("A data de início não pode ser posterior à data de término.");
        }
        Obra obra = buscar(obraId);
        String antes = descrever(obra.getEdicaoGastosInicio(), obra.getEdicaoGastosFim());
        obra.setEdicaoGastosInicio(pedido.inicio());
        obra.setEdicaoGastosFim(pedido.fim());
        obras.save(obra);
        AuditLog.registrar("PERIODO_EDICAO_GASTOS", "Obra", obraId, antes, descrever(pedido.inicio(), pedido.fim()));
        return situacao(obra);
    }

    /** Barra a alteração de um gasto da obra fora do período, exceto para o administrador. */
    public void exigirEdicaoLiberada(Obra obra) {
        if (acesso.isAdmin()) return;
        PeriodoEdicaoGastoResponse periodo = situacao(obra);
        if (periodo.aberto()) return;
        if (periodo.inicio() != null && periodo.hoje().isBefore(periodo.inicio())) {
            throw new Conflict("A edição dos gastos desta obra só abre em " + DATA.format(periodo.inicio())
                    + ". Fale com o administrador.");
        }
        throw new Conflict("O período de edição dos gastos desta obra terminou em " + DATA.format(periodo.fim())
                + ". Fale com o administrador.");
    }

    private Obra buscar(Long obraId) {
        return obras.findById(obraId).orElseThrow(() -> new NotFoundException("Obra não encontrada."));
    }

    private static String descrever(LocalDate inicio, LocalDate fim) {
        return "inicio=" + inicio + ", fim=" + fim;
    }
}
