package com.jaf.application.service;

import com.jaf.application.armazenamento.ArquivoService;
import com.jaf.application.armazenamento.TipoArquivo;
import com.jaf.application.exceptions.BadRequest;
import com.jaf.application.exceptions.Conflict;
import com.jaf.application.exceptions.Forbidden;
import com.jaf.application.exceptions.NotFoundException;
import com.jaf.application.model.Funcionario;
import com.jaf.application.model.Gasto;
import com.jaf.application.model.NotaFiscal;
import com.jaf.application.model.Obra;
import com.jaf.application.model.OcrProcessamento;
import com.jaf.application.repository.FuncionarioRepository;
import com.jaf.application.repository.GastoRepository;
import com.jaf.application.repository.NotaFiscalRepository;
import com.jaf.application.repository.OcrProcessamentoRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NotaFiscalServiceTest {
    private static final byte[] PDF = "%PDF-1.4 nota".getBytes();

    @Mock NotaFiscalRepository notas;
    @Mock GastoRepository gastos;
    @Mock FuncionarioRepository funcionarios;
    @Mock OcrProcessamentoRepository processamentos;
    @Mock ArquivoService arquivos;
    @Mock AcessoObraService acesso;
    NotaFiscalService service;
    Funcionario autor;
    Gasto gasto;

    @BeforeEach void preparar() {
        service = new NotaFiscalService(notas, gastos, funcionarios, processamentos, arquivos, acesso);
        autor = new Funcionario(); autor.setId(5L); autor.setEmail("autor@jaf.com");
        var obra = new Obra(); obra.setId(1L);
        gasto = new Gasto(); gasto.setId(3L); gasto.setObra(obra);
        lenient().when(acesso.atual()).thenReturn(autor);
        lenient().when(gastos.findById(3L)).thenReturn(Optional.of(gasto));
        lenient().when(funcionarios.findById(5L)).thenReturn(Optional.of(autor));
        lenient().when(notas.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
    }

    @Test void anexaArquivoNoArmazenamentoEDescartaSeATransacaoReverter() {
        when(arquivos.armazenar(PDF, "notas", TipoArquivo.NOTAS_FISCAIS)).thenReturn("notas/nova.pdf");

        var resposta = service.anexar(3L, new MockMultipartFile("arquivo", "nf.pdf", "application/pdf", PDF),
                "123", "11.222.333/0001-81", null, null);

        ArgumentCaptor<NotaFiscal> salva = ArgumentCaptor.forClass(NotaFiscal.class);
        verify(notas).saveAndFlush(salva.capture());
        assertEquals("notas/nova.pdf", salva.getValue().getArquivoChave());
        assertEquals("application/pdf", salva.getValue().getContentType());
        assertEquals("11222333000181", resposta.cnpjEmitente());
        assertEquals("nf.pdf", resposta.nomeArquivo());
        verify(arquivos).removerSeReverter("notas/nova.pdf");
    }

    @Test void mesmaNotaNaoPodeIrParaOutroGasto() {
        when(notas.existsBySha256(anyString())).thenReturn(true);
        when(notas.existsByGastoIdAndSha256(eq(3L), anyString())).thenReturn(false);

        var erro = assertThrows(Conflict.class, () -> service.anexar(3L,
                new MockMultipartFile("arquivo", "nf.pdf", "application/pdf", PDF), null, null, null, null));

        assertTrue(erro.getMessage().contains("outro gasto"));
        verify(arquivos, never()).armazenar(any(byte[].class), anyString(), any());
        verify(notas, never()).saveAndFlush(any());
    }

    @Test void mesmoNumeroECnpjNaoPodeIrParaOutroGasto() {
        when(notas.existsByCnpjEmitenteAndNumero("11222333000181", "123")).thenReturn(true);

        assertThrows(Conflict.class, () -> service.anexar(3L,
                new MockMultipartFile("arquivo", "nf.pdf", "application/pdf", PDF), "123", "11222333000181", null, null));
        verify(arquivos, never()).armazenar(any(byte[].class), anyString(), any());
    }

    @Test void rejeitaConteudoQueNaoEhNotaNemCnpjInvalido() {
        assertThrows(BadRequest.class, () -> service.anexar(3L,
                new MockMultipartFile("arquivo", "nf.pdf", "application/pdf", "<script>".getBytes()), null, null, null, null));
        assertThrows(BadRequest.class, () -> service.anexar(3L,
                new MockMultipartFile("arquivo", "nf.pdf", "application/pdf", PDF), null, "11.111.111/1111-11", null, null));
        verifyNoInteractions(arquivos);
    }

    @Test void ocrTransfereOArquivoDaLeituraParaANotaDoGasto() {
        var processamento = new OcrProcessamento("job-1", "autor@jaf.com", 5L, "notas/lida.pdf");
        when(processamentos.findById("job-1")).thenReturn(Optional.of(processamento));
        when(arquivos.ler("notas/lida.pdf")).thenReturn(PDF);

        service.anexarDoOcr(3L, "job-1", "77", null, null, null);

        ArgumentCaptor<NotaFiscal> salva = ArgumentCaptor.forClass(NotaFiscal.class);
        verify(notas).saveAndFlush(salva.capture());
        assertEquals("notas/lida.pdf", salva.getValue().getArquivoChave());
        assertEquals(gasto, salva.getValue().getGasto());
        assertNull(processamento.getArquivoChave(), "a leitura não pode ser reaproveitada em outro gasto");
        verify(processamentos).save(processamento);
        verify(arquivos, never()).armazenar(any(byte[].class), anyString(), any());
    }

    @Test void ocrDeOutroUsuarioOuJaAnexadoNaoViraNota() {
        when(processamentos.findById("alheio"))
                .thenReturn(Optional.of(new OcrProcessamento("alheio", "outro@jaf.com", 9L, "notas/x.pdf")));
        when(processamentos.findById("usado"))
                .thenReturn(Optional.of(new OcrProcessamento("usado", "autor@jaf.com", 5L, null)));

        assertThrows(NotFoundException.class, () -> service.anexarDoOcr(3L, "alheio", null, null, null, null));
        assertThrows(Conflict.class, () -> service.anexarDoOcr(3L, "usado", null, null, null, null));
        verify(notas, never()).saveAndFlush(any());
    }

    @Test void urlExigeAcessoAObraDoGasto() {
        var nota = new NotaFiscal(); nota.setGasto(gasto); nota.setArquivoChave("notas/nf.pdf");
        when(notas.findById(10L)).thenReturn(Optional.of(nota));
        doThrow(new Forbidden("Sem acesso")).when(acesso).exigirObra(1L);

        assertThrows(Forbidden.class, () -> service.url(10L));
        verify(arquivos, never()).gerarUrl(anyString());
    }

    @Test void excluirRemoveOArquivoSoDepoisDoCommit() {
        var nota = new NotaFiscal(); nota.setGasto(gasto); nota.setArquivoChave("notas/nf.pdf");
        when(notas.findById(10L)).thenReturn(Optional.of(nota));

        service.deletar(10L);

        verify(notas).delete(nota);
        verify(arquivos).removerAposCommit("notas/nf.pdf");
    }
}
