package com.jaf.application.service;

import com.jaf.application.dto.GastoDto;
import com.jaf.application.exceptions.*;
import com.jaf.application.model.*;
import com.jaf.application.repository.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

@ExtendWith(MockitoExtension.class)
class GastoServiceTest {
    @Mock GastoRepository gastoRepository;
    @Mock FuncionarioRepository funcionarioRepository;
    @Mock ObraRepository obraRepository;
    @Mock AlocacaoObraRepository alocacaoObraRepository;
    @Mock PagamentoReembolsoRepository pagamentos;
    @Mock AcessoObraService acesso;
    @Mock NotaFiscalRepository notas;
    @Mock com.jaf.application.armazenamento.ArquivoService arquivos;
    @InjectMocks GastoService service;
    Gasto gasto; GastoDto dto;

    @BeforeEach void preparar() {
        var obra = new Obra(); obra.setId(1L);
        var pessoa = new Funcionario(); pessoa.setId(2L);
        gasto = new Gasto(); gasto.setId(3L); gasto.setObra(obra); gasto.setFuncionario(pessoa);
        gasto.setValor(new BigDecimal("100.00")); gasto.setMetodoPagamento("REEMBOLSO");
        dto = new GastoDto(); dto.setObraId(1L); dto.setFuncionarioId(2L); dto.setMetodoPagamento("REEMBOLSO");
        dto.setValor(new BigDecimal("100.00")); dto.setDtGasto(LocalDate.now());
    }

    private void comPagamento() {
        when(gastoRepository.buscarParaAtualizar(3L)).thenReturn(Optional.of(gasto));
        when(pagamentos.totalPago(3L)).thenReturn(new BigDecimal("40.00"));
        when(pagamentos.existsByGastoId(3L)).thenReturn(true);
    }

    @Test void naoPermiteReduzirValorAbaixoDoPago() {
        comPagamento(); dto.setValor(new BigDecimal("39.99"));
        assertThrows(Conflict.class, () -> service.atualizar(3L, dto));
        verify(gastoRepository, never()).saveAndFlush(any());
    }
    @Test void naoPermiteMudarDonoMetodoOuObraComHistorico() {
        comPagamento(); dto.setFuncionarioId(9L);
        assertThrows(Conflict.class, () -> service.atualizar(3L, dto));
        dto.setFuncionarioId(2L); dto.setMetodoPagamento("PIX");
        assertThrows(Conflict.class, () -> service.atualizar(3L, dto));
        dto.setMetodoPagamento("REEMBOLSO"); dto.setObraId(9L);
        assertThrows(Conflict.class, () -> service.atualizar(3L, dto));
    }
    @Test void preservaHistoricoAoEditarDescricaoEValor() {
        comPagamento(); dto.setDescricao("Nota corrigida"); dto.setValor(new BigDecimal("120.00"));
        when(funcionarioRepository.findById(2L)).thenReturn(Optional.of(gasto.getFuncionario()));
        when(obraRepository.findById(1L)).thenReturn(Optional.of(gasto.getObra()));
        when(gastoRepository.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
        assertEquals("Nota corrigida", service.atualizar(3L, dto).getDescricao());
        verify(pagamentos, never()).deleteAll();
        assertFalse(gasto.getReembolsoConcluido());
    }
    @Test void naoPermiteDataDoGastoPosteriorAoPrimeiroPagamento() {
        comPagamento();
        LocalDate dataOriginal = LocalDate.of(2026, 1, 1);
        gasto.setDtGasto(dataOriginal);
        dto.setDtGasto(LocalDate.of(2026, 1, 11));
        when(pagamentos.existsByGastoIdAndDataPagamentoBefore(3L, dto.getDtGasto())).thenReturn(true);

        assertThrows(Conflict.class, () -> service.atualizar(3L, dto));

        assertEquals(dataOriginal, gasto.getDtGasto());
        verify(gastoRepository, never()).saveAndFlush(any());
    }

    @ParameterizedTest
    @ValueSource(ints = {-1, 0})
    void permiteDataDoGastoAnteriorOuIgualAoPrimeiroPagamento(int dias) {
        comPagamento();
        dto.setDtGasto(LocalDate.of(2026, 1, 10).plusDays(dias));
        when(pagamentos.existsByGastoIdAndDataPagamentoBefore(3L, dto.getDtGasto())).thenReturn(false);
        when(funcionarioRepository.findById(2L)).thenReturn(Optional.of(gasto.getFuncionario()));
        when(obraRepository.findById(1L)).thenReturn(Optional.of(gasto.getObra()));
        when(gastoRepository.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));

        assertEquals(dto.getDtGasto(), service.atualizar(3L, dto).getDtGasto());
        verify(pagamentos).existsByGastoIdAndDataPagamentoBefore(3L, dto.getDtGasto());
        verify(pagamentos, never()).deleteAll();
    }

    @Test void editaGastoDeQuemSaiuDaEquipeSemExigirAlocacao() {
        when(gastoRepository.buscarParaAtualizar(3L)).thenReturn(Optional.of(gasto));
        when(pagamentos.totalPago(3L)).thenReturn(BigDecimal.ZERO);
        when(funcionarioRepository.findById(2L)).thenReturn(Optional.of(gasto.getFuncionario()));
        when(obraRepository.findById(1L)).thenReturn(Optional.of(gasto.getObra()));
        when(gastoRepository.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
        dto.setDescricao("Descrição corrigida");

        assertEquals("Descrição corrigida", service.atualizar(3L, dto).getDescricao());

        verify(alocacaoObraRepository, never()).existsAtiva(anyLong(), anyLong(), any(LocalDate.class));
    }

    @Test void naoPassaGastoParaQuemNaoEstaAlocado() {
        var outra = new Funcionario(); outra.setId(9L);
        when(gastoRepository.buscarParaAtualizar(3L)).thenReturn(Optional.of(gasto));
        when(pagamentos.totalPago(3L)).thenReturn(BigDecimal.ZERO);
        when(funcionarioRepository.findById(9L)).thenReturn(Optional.of(outra));
        when(obraRepository.findById(1L)).thenReturn(Optional.of(gasto.getObra()));
        dto.setFuncionarioId(9L);

        assertThrows(Forbidden.class, () -> service.atualizar(3L, dto));

        verify(gastoRepository, never()).saveAndFlush(any());
    }

    @Test void naoDeletaGastoComPagamentos() {
        when(gastoRepository.buscarParaAtualizar(3L)).thenReturn(Optional.of(gasto));
        when(pagamentos.existsByGastoId(3L)).thenReturn(true);
        assertThrows(Conflict.class, () -> service.deletar(3L));
        verify(gastoRepository, never()).deleteById(anyLong());
    }
    @Test void naoPermiteQuitarPorFlagLegada() {
        dto.setReembolsoConcluido(true);
        assertThrows(BadRequest.class, () -> service.criar(dto));
        verify(gastoRepository, never()).save(any());
    }
    @Test void exigeEscopoNaOrigemENoDestino() {
        when(gastoRepository.buscarParaAtualizar(3L)).thenReturn(Optional.of(gasto));
        doThrow(new Forbidden("Sem acesso")).when(acesso).exigirObra(1L);
        assertThrows(Forbidden.class, () -> service.atualizar(3L, dto));
        verifyNoInteractions(pagamentos);
    }
    private void obraComStatus(String status) {
        gasto.getObra().setStatus(status);
        when(funcionarioRepository.findById(2L)).thenReturn(Optional.of(gasto.getFuncionario()));
        when(obraRepository.findById(1L)).thenReturn(Optional.of(gasto.getObra()));
    }

    @Test void obraCanceladaNaoAceitaGasto() {
        obraComStatus("CANCELADA");
        assertThrows(Conflict.class, () -> service.criar(dto));
        verify(gastoRepository, never()).save(any());
    }
    @Test void obraConcluidaSoAceitaGastoDeAdmin() {
        obraComStatus("CONCLUIDA");
        assertThrows(Forbidden.class, () -> service.criar(dto));
        verify(gastoRepository, never()).save(any());
    }
    @Test void comRestricaoDeAutorNaoLancaEmNomeDeOutraPessoa() {
        org.springframework.test.util.ReflectionTestUtils.setField(service, "restringirAutor", true);
        var atual = new Funcionario(); atual.setId(5L); atual.setCargoGlobal(com.jaf.application.enums.Cargo.ENGENHEIRO);
        when(acesso.atual()).thenReturn(atual);
        assertThrows(Forbidden.class, () -> service.criar(dto));
        verify(gastoRepository, never()).save(any());
    }
    @Test void versaoDivergenteNoGastoGeraConflito() {
        when(gastoRepository.buscarParaAtualizar(3L)).thenReturn(Optional.of(gasto));
        gasto.setVersao(1L); dto.setVersao(0L);
        assertThrows(StaleVersion.class, () -> service.atualizar(3L, dto));
        verify(gastoRepository, never()).saveAndFlush(any());
    }
    @Test void paginacaoInvalidaRetornaErroDeCliente() {
        assertThrows(BadRequest.class, () -> service.listarPaginadoFiltrado(null, null, null, null, null, -1, 20, "id", "asc"));
        assertThrows(BadRequest.class, () -> service.listarPaginadoFiltrado(null, null, null, null, null, 0, 201, "id", "asc"));
    }


    @Test void deletarRemoveAsNotasDoGastoEOsArquivosAposOCommit() {
        when(gastoRepository.buscarParaAtualizar(3L)).thenReturn(Optional.of(gasto));
        var nota = new NotaFiscal(); nota.setArquivoChave("notas/nf.pdf");
        when(notas.findByGastoIdOrderByIdAsc(3L)).thenReturn(java.util.List.of(nota));

        service.deletar(3L);

        var ordem = inOrder(notas, gastoRepository);
        ordem.verify(notas).deleteAll(java.util.List.of(nota));
        ordem.verify(gastoRepository).deleteById(3L);
        verify(arquivos).removerAposCommit("notas/nf.pdf");
    }
}
