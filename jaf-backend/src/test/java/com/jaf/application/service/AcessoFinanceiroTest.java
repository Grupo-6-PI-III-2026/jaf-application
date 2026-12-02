package com.jaf.application.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.jaf.application.dto.ObraFinanceiroRequest;
import com.jaf.application.enums.Cargo;
import com.jaf.application.exceptions.*;
import com.jaf.application.model.*;
import com.jaf.application.repository.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import java.math.BigDecimal;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AcessoFinanceiroTest {
    @Mock FuncionarioRepository funcionarios;
    @Mock AlocacaoObraRepository alocacoes;
    @Mock ObraRepository obras;
    @Mock GastoRepository gastos;
    AcessoObraService acesso;
    Funcionario usuario;

    @BeforeEach void preparar() {
        acesso = new AcessoObraService(funcionarios, alocacoes);
        usuario = new Funcionario(); usuario.setId(7L); usuario.setCargoGlobal(Cargo.ENGENHEIRO);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("teste", "", List.of()));
        lenient().when(funcionarios.findByEmailIgnoreCase("teste")).thenReturn(Optional.of(usuario));
    }
    @AfterEach void limpar() { SecurityContextHolder.clearContext(); }

    @Test void financeiroSomenteAdminMesmoComPermissoesDelegadas() {
        var service = new ObraFinanceiroService(obras, gastos, acesso);
        assertThrows(Forbidden.class, () -> service.buscar(1L));
        usuario.setCargoGlobal(Cargo.RESPONSAVEL_ADMINISTRATIVO);
        assertThrows(Forbidden.class, () -> service.atualizar(1L, new ObraFinanceiroRequest(BigDecimal.ONE)));
        verifyNoInteractions(obras, gastos);
    }
    @Test void reembolsoExigeCargoEAlocacaoParaResponsavel() {
        assertThrows(Forbidden.class, () -> acesso.exigirRegistroReembolso(1L));
        usuario.setCargoGlobal(Cargo.RESPONSAVEL_ADMINISTRATIVO);
        assertThrows(Forbidden.class, () -> acesso.exigirRegistroReembolso(1L));
        when(alocacoes.existsAtiva(eq(7L), eq(1L), any())).thenReturn(true);
        assertDoesNotThrow(() -> acesso.exigirRegistroReembolso(1L));
        usuario.setCargoGlobal(Cargo.ADMIN);
        assertDoesNotThrow(() -> acesso.exigirRegistroReembolso(99L));
    }
    @Test void semAutenticacaoNaoExibeFinanceiro() {
        SecurityContextHolder.clearContext();
        assertFalse(acesso.isAdmin());
        assertThrows(Forbidden.class, () -> acesso.exigirObra(1L));
    }
    @Test void respostasProtegemOrcamentoDeObrasDiretasEAninhadas() throws Exception {
        var mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        var obra = new Obra(); obra.setId(1L); obra.setTitulo("Obra"); obra.setOrcamento("99999"); obra.setTotalRecebido(new BigDecimal("500"));
        var gasto = new Gasto(); gasto.setObra(obra); gasto.setFuncionario(usuario); gasto.setValor(BigDecimal.TEN);
        var direto = mapper.readTree(mapper.writeValueAsString(com.jaf.application.dto.ObraResponse.de(obra, false)));
        var aninhado = mapper.readTree(mapper.writeValueAsString(com.jaf.application.dto.GastoResponse.de(gasto, false))).get("obra");
        assertFalse(direto.has("orcamento")); assertFalse(direto.has("totalRecebido"));
        assertFalse(aninhado.has("orcamento")); assertFalse(aninhado.has("totalRecebido"));
        assertEquals("Obra", direto.get("titulo").asText());
        var admin = mapper.readTree(mapper.writeValueAsString(com.jaf.application.dto.ObraResponse.de(obra, true)));
        assertEquals("99999", admin.get("orcamento").asText());
        assertTrue(admin.has("totalRecebido"));
    }
    @Test void jsonExpoeUrlDaFotoMasNuncaAsChavesDosArquivos() throws Exception {
        var mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        var obra = new Obra(); obra.setId(1L); obra.setTitulo("Obra"); obra.setFotoChave("obras/x.png");
        var pessoa = new Funcionario(); pessoa.setId(2L); pessoa.setFotoChave("perfil/y.png");
        var gasto = new Gasto(); gasto.setObra(obra); gasto.setFuncionario(pessoa); gasto.setValor(BigDecimal.TEN);
        var obraJson = mapper.writeValueAsString(com.jaf.application.dto.ObraResponse.de(obra, false, "https://armazenamento/assinada"));
        var json = obraJson + mapper.writeValueAsString(com.jaf.application.dto.GastoResponse.de(gasto, false))
                + mapper.writeValueAsString(obra) + mapper.writeValueAsString(pessoa);
        assertEquals("https://armazenamento/assinada", mapper.readTree(obraJson).get("fotoUrl").asText());
        assertFalse(json.contains("obras/x.png")); assertFalse(json.contains("perfil/y.png"));
    }
    @Test void saldoUsaRecebidoNaoOrcamentoNemParcelasEmDuplicidade() {
        usuario.setCargoGlobal(Cargo.ADMIN);
        var obra = new Obra(); obra.setId(1L); obra.setOrcamento("9999");
        var gasto = new Gasto(); gasto.setValor(new BigDecimal("70.00"));
        when(obras.findById(1L)).thenReturn(Optional.of(obra));
        when(gastos.somarPorObra(1L)).thenReturn(new BigDecimal("70.00"));
        var service = new ObraFinanceiroService(obras, gastos, acesso);
        var resultado = service.atualizar(1L, new ObraFinanceiroRequest(new BigDecimal("100.00")));
        assertEquals(new BigDecimal("30.00"), resultado.saldo());
        assertEquals(new BigDecimal("70.00"), resultado.totalGasto());
        assertEquals(new BigDecimal("9999"), obra.getOrcamento());
        assertThrows(BadRequest.class, () -> service.atualizar(1L, new ObraFinanceiroRequest(new BigDecimal("-1"))));
    }
}
