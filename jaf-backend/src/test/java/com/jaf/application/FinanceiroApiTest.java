package com.jaf.application;

import com.jaf.application.config.GerenciadorTokenJwt;
import com.jaf.application.enums.Cargo;
import com.jaf.application.model.*;
import com.jaf.application.repository.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:api;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver", "spring.datasource.username=sa", "spring.datasource.password=",
        "spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop", "app.seed.enabled=false",
        "spring.rabbitmq.listener.simple.auto-startup=false"
})
@AutoConfigureMockMvc
@Transactional
class FinanceiroApiTest {
    @MockitoBean GerenciadorTokenJwt tokenJwt;
    @Autowired MockMvc mvc;
    @Autowired FuncionarioRepository funcionarios;
    @Autowired ObraRepository obras;
    @Autowired GastoRepository gastos;
    @Autowired AlocacaoObraRepository alocacoes;
    Obra obra;
    Gasto gasto;
    Funcionario engenheiro, responsavel, admin;

    private Funcionario pessoa(String email, Cargo cargo) {
        var pessoa = new Funcionario(); pessoa.setEmail(email); pessoa.setNome(cargo.name()); pessoa.setCargoGlobal(cargo);
        return funcionarios.saveAndFlush(pessoa);
    }
    private org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.UserRequestPostProcessor usuario(Funcionario f, String... permissoes) {
        return user(f.getEmail()).authorities(java.util.Arrays.stream(permissoes).map(SimpleGrantedAuthority::new).toList());
    }
    @BeforeEach void preparar() {
        engenheiro = pessoa("engenheiro@test.invalid", Cargo.ENGENHEIRO);
        responsavel = pessoa("responsavel@test.invalid", Cargo.RESPONSAVEL_ADMINISTRATIVO);
        admin = pessoa("admin@test.invalid", Cargo.ADMIN);
        obra = new Obra(); obra.setTitulo("Obra"); obra.setOrcamento("9000"); obra = obras.saveAndFlush(obra);
        for (var pessoa : List.of(engenheiro, responsavel)) {
            var alocacao = new AlocacaoObra(); alocacao.setFuncionario(pessoa); alocacao.setObra(obra);
            alocacao.setCargo(pessoa.getCargoGlobal()); alocacoes.saveAndFlush(alocacao);
        }
        gasto = new Gasto(); gasto.setObra(obra); gasto.setFuncionario(engenheiro); gasto.setMetodoPagamento("REEMBOLSO");
        gasto.setValor(new BigDecimal("100.00")); gasto.setDtGasto(LocalDate.now()); gasto = gastos.saveAndFlush(gasto);
    }

    @Test void financeiroEDashboardNegadosMesmoComPermissaoDeVisualizarGastos() throws Exception {
        for (var pessoa : List.of(engenheiro, responsavel)) {
            mvc.perform(get("/obras/{id}/financeiro", obra.getId()).with(usuario(pessoa, "VISUALIZAR_GASTOS"))).andExpect(status().isForbidden());
            mvc.perform(put("/obras/{id}/financeiro", obra.getId()).with(usuario(pessoa)).with(csrf()).contentType("application/json").content("{\"totalRecebido\":1000}"))
                    .andExpect(status().isForbidden());
            mvc.perform(get("/dashboard/stats").param("obraId", obra.getId().toString()).with(usuario(pessoa, "VISUALIZAR_GASTOS")))
                    .andExpect(status().isForbidden());
        }
    }
    @Test void respostasDeObraEGastoNaoVazamOrcamentoOuRecebido() throws Exception {
        mvc.perform(get("/obras/{id}", obra.getId()).with(usuario(engenheiro, "VISUALIZAR_OBRA")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.orcamento").doesNotExist()).andExpect(jsonPath("$.totalRecebido").doesNotExist());
        mvc.perform(get("/gastos/{id}", gasto.getId()).with(usuario(engenheiro, "VISUALIZAR_GASTOS")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.obra.orcamento").doesNotExist()).andExpect(jsonPath("$.obra.totalRecebido").doesNotExist());
    }
    @Test void cargosEAlocacaoControlamRegistroEPermissaoControlaLeitura() throws Exception {
        String corpo = "{\"valor\":30,\"dataPagamento\":\"" + LocalDate.now() + "\",\"observacao\":\"Parcela\"}";
        mvc.perform(post("/gastos/{id}/reembolsos", gasto.getId()).with(usuario(engenheiro, "EDITAR_GASTO")).with(csrf()).contentType("application/json").content(corpo))
                .andExpect(status().isForbidden());
        alocacoes.deleteAll(); alocacoes.flush();
        mvc.perform(post("/gastos/{id}/reembolsos", gasto.getId()).with(usuario(responsavel)).with(csrf()).contentType("application/json").content(corpo))
                .andExpect(status().isForbidden());
        mvc.perform(post("/gastos/{id}/reembolsos", gasto.getId()).with(usuario(admin)).with(csrf()).contentType("application/json").content(corpo))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PARCIAL")).andExpect(jsonPath("$.totalPago").value(30))
                .andExpect(jsonPath("$.saldoPendente").value(70)).andExpect(jsonPath("$.pagamentos.length()").value(1));
        mvc.perform(get("/gastos/{id}/reembolsos", gasto.getId()).with(usuario(engenheiro)))
                .andExpect(status().isForbidden());
    }
    @Test void alocacaoEncerradaDeixaDeListarObraEGastos() throws Exception {
        mvc.perform(get("/gastos/paginado").with(usuario(engenheiro, "VISUALIZAR_GASTOS")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1));
        alocacoes.findByFuncionarioIdAndObraId(engenheiro.getId(), obra.getId()).forEach(a -> {
            a.setDtInicio(LocalDate.now().minusDays(30)); a.setDtFim(LocalDate.now().minusDays(1)); alocacoes.saveAndFlush(a);
        });
        mvc.perform(get("/gastos/paginado").with(usuario(engenheiro, "VISUALIZAR_GASTOS")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
        mvc.perform(get("/gastos").param("obraId", obra.getId().toString()).with(usuario(engenheiro, "VISUALIZAR_GASTOS")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/obras/paginado").with(usuario(engenheiro, "VISUALIZAR_OBRA")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.content.length()").value(0));
    }
    @Test void edicaoDevolveAVersaoNovaDaObraEDoGasto() throws Exception {
        String corpoObra = "{\"titulo\":\"Obra %s\",\"orcamento\":\"9000\",\"status\":\"EM_ANDAMENTO\",\"dtInicio\":\"2026-01-01\",\"dtTerminoPrevisto\":\"2027-12-31\",\"versao\":%d}";
        long versaoObra = obra.getVersao();
        mvc.perform(put("/obras/{id}", obra.getId()).with(usuario(admin, "EDITAR_OBRA")).with(csrf()).contentType("application/json")
                .content(corpoObra.formatted("editada", versaoObra)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.versao").value(versaoObra + 1));
        mvc.perform(put("/obras/{id}", obra.getId()).with(usuario(admin, "EDITAR_OBRA")).with(csrf()).contentType("application/json")
                .content(corpoObra.formatted("editada de novo", versaoObra + 1)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.versao").value(versaoObra + 2));
        long versaoGasto = gasto.getVersao();
        String corpoGasto = "{\"descricao\":\"Corrigido\",\"categoria\":\"Teste\",\"metodoPagamento\":\"REEMBOLSO\",\"etapa\":\"ETAPA 1\",\"valor\":100,"
                + "\"dtGasto\":\"" + LocalDate.now() + "\",\"funcionarioId\":" + engenheiro.getId() + ",\"obraId\":" + obra.getId() + ",\"versao\":" + versaoGasto + "}";
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(admin, "EDITAR_GASTO")).with(csrf()).contentType("application/json").content(corpoGasto))
                .andExpect(status().isOk()).andExpect(jsonPath("$.versao").value(versaoGasto + 1));
    }
    @Test void rotaDesconhecidaEMetodoErradoNaoViramErro500() throws Exception {
        mvc.perform(get("/nao-existe").with(usuario(admin))).andExpect(status().isNotFound());
        mvc.perform(delete("/gastos/paginado/x/y").with(usuario(admin)).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(post("/obras/{id}/financeiro", obra.getId()).with(usuario(admin)).with(csrf())).andExpect(status().isMethodNotAllowed());
    }
    @Test void gastoRecusaDataAbsurdaEEtapaInexistente() throws Exception {
        String corpo = "{\"descricao\":\"X\",\"categoria\":\"Teste\",\"metodoPagamento\":\"PIX\",\"etapa\":\"%s\",\"valor\":10,"
                + "\"dtGasto\":\"%s\",\"funcionarioId\":" + engenheiro.getId() + ",\"obraId\":" + obra.getId() + "}";
        for (String invalido : List.of(corpo.formatted("ETAPA 1", "1900-01-01"), corpo.formatted("", LocalDate.now()),
                corpo.formatted("ETAPA 9", LocalDate.now()))) {
            mvc.perform(post("/gastos").with(usuario(admin, "CRIAR_GASTO")).with(csrf()).contentType("application/json").content(invalido))
                    .andExpect(status().isBadRequest());
        }
    }
    @Test void alocacaoRecusaSobreposicaoNaEdicaoEEncerramentoAntesDoInicio() throws Exception {
        var hoje = LocalDate.now();
        var atual = alocacoes.findByFuncionarioIdAndObraId(engenheiro.getId(), obra.getId()).get(0);
        atual.setDtInicio(hoje.minusDays(30)); atual.setDtFim(hoje); alocacoes.saveAndFlush(atual);
        var futura = new AlocacaoObra(); futura.setFuncionario(engenheiro); futura.setObra(obra); futura.setCargo(Cargo.ENGENHEIRO);
        futura.setDtInicio(hoje.plusDays(10)); futura = alocacoes.saveAndFlush(futura);
        String corpo = "{\"funcionarioId\":" + engenheiro.getId() + ",\"obraId\":" + obra.getId()
                + ",\"cargoNaObra\":\"" + atual.getCargo().name() + "\",\"dtInicio\":\"" + hoje.minusDays(30) + "\"}";
        mvc.perform(put("/alocacoes/{id}", atual.getId()).with(usuario(admin, "EDITAR_ALOCACAO")).with(csrf())
                        .contentType("application/json").content(corpo))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("sobrepõe")));
        mvc.perform(patch("/alocacoes/{id}/encerrar", futura.getId()).with(usuario(admin, "EDITAR_ALOCACAO")).with(csrf()))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("ainda não começou")));
    }
    @Test void datasDecimaisEStatusInvalidosRetornam400() throws Exception {
        mvc.perform(get("/presencas/obra/{id}/data/2026-02-30", obra.getId()).with(usuario(admin, "VISUALIZAR_PRESENCAS")))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/gastos").param("statusReembolso", "INVALIDO").with(usuario(admin, "VISUALIZAR_GASTOS")))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/gastos/{id}/reembolsos", gasto.getId()).with(usuario(admin)).with(csrf()).contentType("application/json")
                .content("{\"valor\":0.001,\"dataPagamento\":\"" + LocalDate.now() + "\"}"))
                .andExpect(status().isBadRequest());
    }
    @Test void presencaManualExigePermissaoELeituraExigeEscopo() throws Exception {
        String corpo = "{\"funcionarioId\":" + engenheiro.getId() + ",\"obraId\":" + obra.getId() + ",\"data\":\"" + LocalDate.now() + "\",\"presente\":true}";
        mvc.perform(post("/presencas").with(usuario(engenheiro, "VISUALIZAR_PRESENCAS")).with(csrf()).contentType("application/json").content(corpo))
                .andExpect(status().isForbidden());
        mvc.perform(post("/presencas").with(usuario(engenheiro, "REGISTRAR_PRESENCA")).with(csrf()).contentType("application/json").content(corpo))
                .andExpect(status().isCreated());
        var fora = obras.saveAndFlush(new Obra());
        mvc.perform(get("/presencas/obra/{id}/data/{data}", fora.getId(), LocalDate.now()).with(usuario(engenheiro, "VISUALIZAR_PRESENCAS")))
                .andExpect(status().isForbidden());
    }
    @Test void loteDePresencaGravaVariosDiasDeUmaVez() throws Exception {
        var hoje = LocalDate.now();
        // A alocação ganha dtInicio = hoje ao ser salva; recua para "ontem" fazer parte dela.
        alocacoes.findByFuncionarioIdAndObraId(responsavel.getId(), obra.getId()).forEach(a -> {
            a.setDtInicio(hoje.minusDays(10)); alocacoes.saveAndFlush(a);
        });
        String item = "{\"data\":\"%s\",\"funcionarioId\":" + responsavel.getId() + ",\"presente\":true}";
        String doisDias = "{\"registros\":[" + item.formatted(hoje.minusDays(1)) + "," + item.formatted(hoje) + "]}";
        mvc.perform(put("/presencas/obra/{id}/registros", obra.getId()).with(usuario(engenheiro, "VISUALIZAR_PRESENCAS")).with(csrf())
                .contentType("application/json").content(doisDias)).andExpect(status().isForbidden());
        mvc.perform(put("/presencas/obra/{id}/registros", obra.getId()).with(usuario(engenheiro, "REGISTRAR_PRESENCA")).with(csrf())
                .contentType("application/json").content("{\"registros\":[" + item.formatted(hoje.plusDays(1)) + "]}"))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/presencas/obra/{id}/registros", obra.getId()).with(usuario(engenheiro, "REGISTRAR_PRESENCA")).with(csrf())
                .contentType("application/json").content(doisDias)).andExpect(status().isNoContent());

        mvc.perform(get("/presencas/obra/{id}/resumo", obra.getId()).param("from", hoje.minusDays(1).toString()).param("to", hoje.toString())
                        .with(usuario(engenheiro, "VISUALIZAR_PRESENCAS")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.colaboradores[?(@.funcionarioId == " + responsavel.getId() + ")].dias[*].status")
                        .value(org.hamcrest.Matchers.contains("PRESENTE", "PRESENTE")));
    }
    @Test void registroDoDiaEhIdempotenteERespeitaPermissaoPorRegistro() throws Exception {
        var hoje = LocalDate.now();
        String presente = "{\"registros\":[{\"funcionarioId\":" + engenheiro.getId() + ",\"presente\":true}]}";
        String falta = presente.replace("true", "false");
        mvc.perform(put("/presencas/obra/{id}/dia/{data}", obra.getId(), hoje).with(usuario(engenheiro, "VISUALIZAR_PRESENCAS")).with(csrf())
                .contentType("application/json").content(presente)).andExpect(status().isForbidden());
        for (int i = 0; i < 2; i++) {
            mvc.perform(put("/presencas/obra/{id}/dia/{data}", obra.getId(), hoje).with(usuario(engenheiro, "REGISTRAR_PRESENCA")).with(csrf())
                    .contentType("application/json").content(presente)).andExpect(status().isNoContent());
        }
        // Mudar um registro existente exige EDITAR_PRESENCA, mesmo com REGISTRAR_PRESENCA.
        mvc.perform(put("/presencas/obra/{id}/dia/{data}", obra.getId(), hoje).with(usuario(engenheiro, "REGISTRAR_PRESENCA")).with(csrf())
                .contentType("application/json").content(falta)).andExpect(status().isForbidden());
        mvc.perform(put("/presencas/obra/{id}/dia/{data}", obra.getId(), hoje.plusDays(1)).with(usuario(engenheiro, "REGISTRAR_PRESENCA")).with(csrf())
                .contentType("application/json").content(presente)).andExpect(status().isBadRequest());
        mvc.perform(put("/presencas/obra/{id}/dia/{data}", obra.getId(), hoje).with(usuario(engenheiro, "REGISTRAR_PRESENCA")).with(csrf())
                .contentType("application/json").content("{\"registros\":[]}")).andExpect(status().isBadRequest());

        mvc.perform(get("/presencas/obra/{id}/resumo", obra.getId()).param("from", hoje.toString()).param("to", hoje.toString())
                        .with(usuario(engenheiro, "VISUALIZAR_PRESENCAS")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.colaboradores.length()").value(2))
                .andExpect(jsonPath("$.colaboradores[?(@.funcionarioId == " + engenheiro.getId() + ")].dias[0].status")
                        .value(org.hamcrest.Matchers.hasItem("PRESENTE")));
        var fora = obras.saveAndFlush(new Obra());
        mvc.perform(get("/presencas/obra/{id}/resumo", fora.getId()).param("from", hoje.toString()).param("to", hoje.toString())
                .with(usuario(engenheiro, "VISUALIZAR_PRESENCAS"))).andExpect(status().isForbidden());
    }
}