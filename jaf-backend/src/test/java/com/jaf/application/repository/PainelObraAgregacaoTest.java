package com.jaf.application.repository;

import com.jaf.application.dto.PainelObraResponse;
import com.jaf.application.enums.Cargo;
import com.jaf.application.exceptions.BadRequest;
import com.jaf.application.exceptions.Forbidden;
import com.jaf.application.model.Funcionario;
import com.jaf.application.model.Gasto;
import com.jaf.application.model.Obra;
import com.jaf.application.model.PagamentoReembolso;
import com.jaf.application.service.AcessoObraService;
import com.jaf.application.service.GastoHistoricoService;
import com.jaf.application.service.PainelObraService;
import com.jaf.application.service.PeriodoEdicaoGastoService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** Confere, com o banco, os totais do painel de fechamento da obra. "Hoje" é 15/06/2026. */
@DataJpaTest(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"}, showSql = false)
@Import({PainelObraService.class, AcessoObraService.class, GastoHistoricoService.class, PeriodoEdicaoGastoService.class,
        PainelObraAgregacaoTest.Relogio.class})
class PainelObraAgregacaoTest {
    @TestConfiguration
    static class Relogio {
        @Bean Clock businessClock() {
            return Clock.fixed(Instant.parse("2026-06-15T12:00:00Z"), ZoneId.of("America/Sao_Paulo"));
        }
    }

    @Autowired GastoRepository gastos;
    @Autowired ObraRepository obras;
    @Autowired FuncionarioRepository funcionarios;
    @Autowired PagamentoReembolsoRepository pagamentos;
    @Autowired PainelObraService service;

    @AfterEach void limpar() { SecurityContextHolder.clearContext(); }

    private Funcionario pessoa(String nome, Cargo cargo) {
        var pessoa = new Funcionario(); pessoa.setNome(nome); pessoa.setEmail(UUID.randomUUID() + "@test.invalid"); pessoa.setCargoGlobal(cargo);
        return funcionarios.saveAndFlush(pessoa);
    }

    private void entrarComo(Funcionario pessoa) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(pessoa.getEmail(), "", List.of()));
    }

    private Gasto gasto(Obra obra, Funcionario pessoa, String valor, String data, String metodo, String categoria) {
        var gasto = new Gasto();
        gasto.setObra(obra); gasto.setFuncionario(pessoa);
        gasto.setValor(new BigDecimal(valor)); gasto.setDtGasto(LocalDate.parse(data));
        gasto.setCategoria(categoria); gasto.setMetodoPagamento(metodo);
        gasto.setReembolsavel("REEMBOLSO".equals(metodo));
        return gastos.saveAndFlush(gasto);
    }

    private void pagar(Gasto gasto, String valor, boolean estornado) {
        var pagamento = new PagamentoReembolso();
        pagamento.setGasto(gasto); pagamento.setValor(new BigDecimal(valor)); pagamento.setDataPagamento(LocalDate.of(2026, 5, 30));
        if (estornado) pagamento.setCanceladoEm(java.time.LocalDateTime.now());
        pagamentos.saveAndFlush(pagamento);
    }

    private static void igual(String esperado, BigDecimal valor) {
        assertEquals(0, new BigDecimal(esperado).compareTo(valor), () -> "esperado " + esperado + ", veio " + valor);
    }

    @Test void fechamentoDoMesSomaSoOMesEDaObra() {
        var admin = pessoa("Admin", Cargo.ADMIN);
        var ana = pessoa("Ana", Cargo.ENGENHEIRO);
        var bruno = pessoa("Bruno", Cargo.ENGENHEIRO);
        entrarComo(admin);
        var obra = new Obra(); obra.setTitulo("Casa"); obra.setOrcamento(new BigDecimal("5000.00"));
        obra = obras.saveAndFlush(obra);
        var outra = obras.saveAndFlush(new Obra());

        gasto(obra, ana, "300.00", "2026-04-30", "PIX", "Material");
        gasto(obra, ana, "1000.00", "2026-05-01", "PIX", "Material");
        gasto(obra, bruno, "500.00", "2026-05-15", "CARTAO_CREDITO", "Pintura");
        var reembolsoBruno = gasto(obra, bruno, "200.00", "2026-05-31", "REEMBOLSO", "Material");
        gasto(obra, ana, "50.00", "2026-05-20", "REEMBOLSO", null);
        gasto(obra, ana, "50.00", "2026-06-01", "PIX", "Material");
        gasto(outra, ana, "999.00", "2026-05-10", "PIX", "Material");
        pagar(reembolsoBruno, "120.00", false);
        pagar(reembolsoBruno, "60.00", true); // estornado: não conta

        PainelObraResponse maio = service.buscar(obra.getId(), "2026-05");

        assertEquals("2026-05", maio.periodo());
        assertEquals(List.of("2026-06", "2026-05", "2026-04"), maio.meses());
        igual("1750.00", maio.total());
        assertEquals(4, maio.quantidade());
        assertEquals("PIX", maio.porPagamento().get(0).chave());
        igual("1000.00", maio.porPagamento().get(0).valor());
        assertEquals(List.of("PIX", "CARTAO_CREDITO", "REEMBOLSO"), maio.porPagamento().stream().map(PainelObraResponse.Fatia::chave).toList());
        igual("250.00", maio.porPagamento().get(2).valor());
        assertEquals(2, maio.porPagamento().get(2).quantidade());
        assertEquals("Material", maio.porCategoria().get(0).chave());
        igual("1200.00", maio.porCategoria().get(0).valor());
        assertNull(maio.porCategoria().get(maio.porCategoria().size() - 1).chave(), "gasto sem categoria aparece por último");
        assertEquals(List.of("Ana", "Bruno"), maio.porFuncionario().stream().map(PainelObraResponse.FatiaFuncionario::nome).toList());
        igual("1050.00", maio.porFuncionario().get(0).valor());

        // Bruno: 200 a reembolsar, 120 pagos (o estorno de 60 não conta). Ana: 50, nada pago.
        assertEquals(2, maio.reembolsos().size());
        var primeiro = maio.reembolsos().get(0);
        var segundo = maio.reembolsos().get(1);
        assertEquals("Bruno", primeiro.nome());
        igual("200.00", primeiro.valor()); igual("120.00", primeiro.pago()); igual("80.00", primeiro.falta());
        assertEquals("Ana", segundo.nome());
        igual("50.00", segundo.valor()); igual("0", segundo.pago()); igual("50.00", segundo.falta());

        // Orçamento usado conta a obra até o fim de maio (abril + maio).
        igual("5000.00", maio.orcamento().valor());
        igual("2050.00", maio.orcamento().usado());

        assertEquals(List.of("2026-04", "2026-05", "2026-06"), maio.totaisPorMes().stream().map(PainelObraResponse.TotalMes::mes).toList());
        igual("1750.00", maio.totaisPorMes().get(1).valor());
    }

    @Test void obraTodaEMesPadrao() {
        var admin = pessoa("Admin", Cargo.ADMIN);
        entrarComo(admin);
        var obra = obras.saveAndFlush(new Obra());
        gasto(obra, admin, "300.00", "2026-03-10", "PIX", "Material");
        gasto(obra, admin, "100.00", "2026-05-10", "PIX", "Material");

        var toda = service.buscar(obra.getId(), "obra");
        assertNull(toda.periodo());
        igual("400.00", toda.total());
        assertNull(toda.orcamento(), "obra sem orçamento não mostra o quadro");

        // Junho (mês atual) não teve gasto: abre no último mês com gasto.
        assertEquals("2026-05", service.buscar(obra.getId(), null).periodo());

        var semGasto = obras.saveAndFlush(new Obra());
        var vazio = service.buscar(semGasto.getId(), null);
        assertNull(vazio.periodo());
        assertTrue(vazio.meses().isEmpty());
        igual("0", vazio.total());
    }

    @Test void mesQueNaoAconteceuEUsuarioSemSerAdminSaoRecusados() {
        var admin = pessoa("Admin", Cargo.ADMIN);
        entrarComo(admin);
        var obra = obras.saveAndFlush(new Obra());
        Long id = obra.getId();
        assertThrows(BadRequest.class, () -> service.buscar(id, "2026-07"));
        assertThrows(BadRequest.class, () -> service.buscar(id, "junho"));
        assertDoesNotThrow(() -> service.buscar(id, "2026-06"));

        entrarComo(pessoa("Eng", Cargo.ENGENHEIRO));
        assertThrows(Forbidden.class, () -> service.buscar(id, null));
    }
}
