package com.jaf.application.service;

import com.jaf.application.dto.PresencaDiaRequest;
import com.jaf.application.dto.PresencaDto;
import com.jaf.application.dto.PresencaRegistrosRequest;
import com.jaf.application.dto.PresencaResumoDto;
import com.jaf.application.enums.Cargo;
import com.jaf.application.enums.Permissao;
import com.jaf.application.enums.StatusPresencaDia;
import com.jaf.application.exceptions.*;
import com.jaf.application.model.*;
import com.jaf.application.repository.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PresencaServiceTest {
    @Mock PresencaRepository presencaRepository;
    @Mock FuncionarioRepository funcionarioRepository;
    @Mock ObraRepository obraRepository;
    @Mock AlocacaoObraRepository alocacaoObraRepository;
    @Mock AcessoObraService acesso;
    @Mock DiaEspecialRepository diasEspeciais;
    @InjectMocks PresencaService service;

    private PresencaDto dto() {
        var dto = new PresencaDto(); dto.setObraId(1L); dto.setFuncionarioId(2L);
        dto.setData(HOJE); dto.setPresente(true); return dto;
    }
    @Test void leituraEMutacaoExigemEscopo() {
        doThrow(new Forbidden("Sem escopo")).when(acesso).exigirObra(1L);
        assertThrows(Forbidden.class, () -> service.listarPorObraEData(1L, HOJE));
        assertThrows(Forbidden.class, () -> service.criar(dto()));
        verifyNoInteractions(presencaRepository);
    }
    @Test void rejeitaFuturoEPeriodoInvertido() {
        var dto = dto(); dto.setData(HOJE.plusDays(1));
        assertThrows(BadRequest.class, () -> service.criar(dto));
        when(obraRepository.existsById(1L)).thenReturn(true);
        assertThrows(BadRequest.class, () -> service.listarPorObraEPeriodo(1L, HOJE, HOJE.minusDays(1)));
    }
    @Test void edicaoExigeAlocacaoNaData() {
        var registro = new Presenca(); var obra = new Obra(); obra.setId(1L); registro.setObra(obra);
        when(presencaRepository.findById(3L)).thenReturn(Optional.of(registro));
        when(alocacaoObraRepository.findByFuncionarioIdAndObraId(2L, 1L)).thenReturn(List.of());
        assertThrows(Conflict.class, () -> service.atualizar(3L, dto()));
    }
    @Test void rejeitaHorariosIncoerentes() {
        var alocacao = new AlocacaoObra();
        when(alocacaoObraRepository.findByFuncionarioIdAndObraId(2L, 1L)).thenReturn(List.of(alocacao));
        var dto = dto(); dto.setHorarioEntrada(LocalTime.of(10, 0)); dto.setHorarioSaida(LocalTime.of(9, 0));
        assertThrows(BadRequest.class, () -> service.criar(dto));
        dto.setPresente(false); dto.setHorarioSaida(null);
        assertThrows(BadRequest.class, () -> service.criar(dto));
    }
    @Test void alternarParaAusenteLimpaHorarios() {
        var registro = new Presenca(); var obra = new Obra(); obra.setId(1L); registro.setObra(obra);
        registro.setData(HOJE); registro.setPresente(true); registro.setHorarioEntrada(LocalTime.of(8, 0));
        when(presencaRepository.findById(3L)).thenReturn(Optional.of(registro));
        service.alternarPresenca(3L);
        assertFalse(registro.getPresente()); assertNull(registro.getHorarioEntrada());
        verify(presencaRepository).save(registro);
    }

    // ── Quadro de presença (resumo) e registro do dia ─────────────────────────

    private static final LocalDate HOJE = LocalDate.now();
    /** Segunda-feira de uma semana inteira no passado: datas determinísticas para PENDENTE e FIM_DE_SEMANA. */
    private static final LocalDate SEGUNDA = HOJE.minusWeeks(2).with(DayOfWeek.MONDAY);

    private Funcionario pessoa(long id, String nome) {
        var f = new Funcionario(); f.setId(id); f.setNome(nome); f.setCargoGlobal(Cargo.PEDREIRO); return f;
    }
    private AlocacaoObra alocacao(Funcionario f, Cargo cargo, LocalDate inicio, LocalDate fim) {
        var a = new AlocacaoObra(); a.setFuncionario(f); a.setCargo(cargo); a.setDtInicio(inicio); a.setDtFim(fim); return a;
    }
    private Presenca registro(long id, Funcionario f, LocalDate data, boolean presente) {
        var p = new Presenca(); p.setId(id); p.setFuncionario(f); p.setData(data); p.setPresente(presente); return p;
    }
    private List<StatusPresencaDia> status(PresencaResumoDto.Colaborador c) {
        return c.dias().stream().map(PresencaResumoDto.Dia::status).toList();
    }

    @Test void resumoClassificaCadaDiaEIncluiHistoricoDeDesalocados() {
        var bruno = pessoa(2, "Bruno"); var ana = pessoa(3, "ana"); var carlos = pessoa(4, "Carlos");
        when(obraRepository.existsById(1L)).thenReturn(true);
        when(alocacaoObraRepository.findByObraId(1L)).thenReturn(List.of(
                alocacao(bruno, Cargo.MESTRE_DE_OBRAS, null, null),
                alocacao(ana, Cargo.ARQUITETO, SEGUNDA.plusDays(2), null),
                alocacao(carlos, Cargo.PINTOR, null, SEGUNDA.minusDays(1))));
        when(presencaRepository.findByObraIdAndDataBetween(1L, SEGUNDA, SEGUNDA.plusDays(6))).thenReturn(List.of(
                registro(10, bruno, SEGUNDA, true), registro(11, bruno, SEGUNDA.plusDays(1), false),
                registro(12, carlos, SEGUNDA.plusDays(2), true)));

        var resumo = service.resumir(1L, SEGUNDA, SEGUNDA.plusDays(6));

        assertEquals(List.of("ana", "Bruno", "Carlos"), resumo.colaboradores().stream().map(PresencaResumoDto.Colaborador::funcionarioNome).toList());
        var anaDias = resumo.colaboradores().get(0); var brunoDias = resumo.colaboradores().get(1); var carlosDias = resumo.colaboradores().get(2);
        assertEquals(List.of(StatusPresencaDia.PRESENTE, StatusPresencaDia.AUSENTE, StatusPresencaDia.PENDENTE, StatusPresencaDia.PENDENTE,
                StatusPresencaDia.PENDENTE, StatusPresencaDia.FIM_DE_SEMANA, StatusPresencaDia.FIM_DE_SEMANA), status(brunoDias));
        assertEquals(10L, brunoDias.dias().get(0).presencaId());
        assertNull(brunoDias.dias().get(2).presencaId());
        assertEquals("MESTRE_DE_OBRAS", brunoDias.funcionarioCargo());
        assertEquals(List.of(StatusPresencaDia.NAO_ALOCADO, StatusPresencaDia.NAO_ALOCADO, StatusPresencaDia.PENDENTE), status(anaDias).subList(0, 3));
        // Desalocado antes do período, mas com registro nele: aparece, e só o dia registrado tem status.
        assertEquals(StatusPresencaDia.PRESENTE, status(carlosDias).get(2));
        assertEquals(StatusPresencaDia.NAO_ALOCADO, status(carlosDias).get(3));
        assertEquals("PINTOR", carlosDias.funcionarioCargo());
    }

    @Test void resumoMarcaFuturoEValidaPeriodo() {
        var bruno = pessoa(2, "Bruno");
        when(obraRepository.existsById(1L)).thenReturn(true);
        when(alocacaoObraRepository.findByObraId(1L)).thenReturn(List.of(alocacao(bruno, Cargo.PEDREIRO, null, null)));
        var resumo = service.resumir(1L, HOJE, HOJE.plusDays(1));
        assertEquals(HOJE, resumo.hoje());
        assertEquals(StatusPresencaDia.FUTURO, status(resumo.colaboradores().get(0)).get(1));

        assertThrows(BadRequest.class, () -> service.resumir(1L, HOJE, HOJE.minusDays(1)));
        assertThrows(BadRequest.class, () -> service.resumir(1L, HOJE.minusDays(PresencaService.MAX_DIAS_RESUMO), HOJE));
    }

    private PresencaDiaRequest dia(Object... pares) {
        var itens = new ArrayList<PresencaDiaRequest.Item>();
        for (int i = 0; i < pares.length; i += 2) itens.add(new PresencaDiaRequest.Item((Long) pares[i], (Boolean) pares[i + 1]));
        return new PresencaDiaRequest(itens);
    }

    private void prepararDia(Presenca... existentes) {
        var obra = new Obra(); obra.setId(1L);
        when(obraRepository.findById(1L)).thenReturn(Optional.of(obra));
        lenient().when(alocacaoObraRepository.findByObraId(1L)).thenReturn(List.of(
                alocacao(pessoa(2, "Bruno"), Cargo.PEDREIRO, null, null),
                alocacao(pessoa(3, "Ana"), Cargo.PEDREIRO, null, null)));
        lenient().when(presencaRepository.findByObraIdAndDataBetween(eq(1L), any(), any())).thenReturn(List.of(existentes));
    }

    @SuppressWarnings("unchecked")
    private List<Presenca> salvos() {
        ArgumentCaptor<Iterable<Presenca>> captor = ArgumentCaptor.forClass(Iterable.class);
        verify(presencaRepository).saveAll(captor.capture());
        var lista = new ArrayList<Presenca>(); captor.getValue().forEach(lista::add); return lista;
    }

    @Test void registrarDiaCriaAlteraEIgnoraQuemJaEstaNoStatusPedido() {
        var existente = registro(10, pessoa(2, "Bruno"), SEGUNDA, true); existente.setHorarioEntrada(LocalTime.of(7, 0));
        prepararDia(existente);
        when(acesso.possuiPermissao(Permissao.REGISTRAR_PRESENCA)).thenReturn(true);
        when(acesso.possuiPermissao(Permissao.EDITAR_PRESENCA)).thenReturn(true);

        service.registrarDia(1L, SEGUNDA, dia(2L, false, 3L, true));

        var salvos = salvos();
        assertEquals(2, salvos.size());
        assertSame(existente, salvos.get(0));
        assertFalse(existente.getPresente()); assertNull(existente.getHorarioEntrada());
        assertEquals(3L, salvos.get(1).getFuncionario().getId());
        assertEquals(SEGUNDA, salvos.get(1).getData());
        assertTrue(salvos.get(1).getPresente());
    }

    @Test void registrarDiaRepetidoNaoGravaNemExigeEdicao() {
        prepararDia(registro(10, pessoa(2, "Bruno"), SEGUNDA, true));
        service.registrarDia(1L, SEGUNDA, dia(2L, true));
        assertTrue(salvos().isEmpty());
    }

    @Test void registrarDiaExigePermissaoConformeOAlvo() {
        prepararDia(registro(10, pessoa(2, "Bruno"), SEGUNDA, true));
        when(acesso.possuiPermissao(Permissao.REGISTRAR_PRESENCA)).thenReturn(false);
        when(acesso.possuiPermissao(Permissao.EDITAR_PRESENCA)).thenReturn(true);
        assertThrows(Forbidden.class, () -> service.registrarDia(1L, SEGUNDA, dia(3L, true)));

        when(acesso.possuiPermissao(Permissao.REGISTRAR_PRESENCA)).thenReturn(true);
        when(acesso.possuiPermissao(Permissao.EDITAR_PRESENCA)).thenReturn(false);
        assertThrows(Forbidden.class, () -> service.registrarDia(1L, SEGUNDA, dia(3L, true, 2L, false)));
        verify(presencaRepository, never()).saveAll(any());
    }

    @Test void registrarDiaRejeitaFuturoDuplicadoENaoAlocadoSemGravarNada() {
        prepararDia();
        assertThrows(BadRequest.class, () -> service.registrarDia(1L, HOJE.plusDays(1), dia(2L, true)));
        assertThrows(BadRequest.class, () -> service.registrarDia(1L, SEGUNDA, dia(2L, true, 2L, false)));
        when(acesso.possuiPermissao(any())).thenReturn(true);
        var erro = assertThrows(Conflict.class, () -> service.registrarDia(1L, SEGUNDA, dia(2L, true, 99L, true)));
        assertTrue(erro.getMessage().contains("não está alocado"));
        verify(presencaRepository, never()).saveAll(any());
    }

    private PresencaRegistrosRequest lote(PresencaRegistrosRequest.Item... itens) {
        return new PresencaRegistrosRequest(List.of(itens));
    }

    @Test void loteGravaVariosDiasDeUmaVezConsultandoSoOIntervalo() {
        var bruno = pessoa(2, "Bruno");
        var segunda = registro(10, bruno, SEGUNDA, false);
        prepararDia(segunda);
        when(acesso.possuiPermissao(Permissao.REGISTRAR_PRESENCA)).thenReturn(true);
        when(acesso.possuiPermissao(Permissao.EDITAR_PRESENCA)).thenReturn(true);

        // "Marcar pendências como presença": a falta já registrada na segunda não entra no lote e não muda.
        service.registrar(1L, lote(
                new PresencaRegistrosRequest.Item(SEGUNDA.plusDays(1), 2L, true),
                new PresencaRegistrosRequest.Item(SEGUNDA.plusDays(2), 2L, true),
                new PresencaRegistrosRequest.Item(SEGUNDA.plusDays(2), 3L, true)));

        verify(presencaRepository).findByObraIdAndDataBetween(1L, SEGUNDA.plusDays(1), SEGUNDA.plusDays(2));
        var salvos = salvos();
        assertEquals(3, salvos.size());
        assertTrue(salvos.stream().allMatch(Presenca::getPresente));
        assertFalse(segunda.getPresente());
    }

    @Test void loteRejeitaPessoaRepetidaNoMesmoDiaEDataFuturaSemGravarNada() {
        prepararDia(registro(10, pessoa(2, "Bruno"), SEGUNDA, true));
        assertThrows(BadRequest.class, () -> service.registrar(1L, lote(
                new PresencaRegistrosRequest.Item(SEGUNDA, 2L, true),
                new PresencaRegistrosRequest.Item(SEGUNDA, 2L, false))));
        assertThrows(BadRequest.class, () -> service.registrar(1L, lote(
                new PresencaRegistrosRequest.Item(SEGUNDA, 2L, true),
                new PresencaRegistrosRequest.Item(HOJE.plusDays(1), 2L, true))));
        verify(presencaRepository, never()).saveAll(any());
    }

    @Test void registrarDiaExigeEscopoDaObra() {
        doThrow(new Forbidden("Sem escopo")).when(acesso).exigirObra(1L);
        assertThrows(Forbidden.class, () -> service.registrarDia(1L, SEGUNDA, dia(2L, true)));
        assertThrows(Forbidden.class, () -> service.registrar(1L, lote(new PresencaRegistrosRequest.Item(SEGUNDA, 2L, true))));
        assertThrows(Forbidden.class, () -> service.resumir(1L, SEGUNDA, SEGUNDA));
        verifyNoInteractions(presencaRepository);
    }
}