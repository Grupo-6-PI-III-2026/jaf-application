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
    @Autowired GastoHistoricoRepository historicos;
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
            mvc.perform(get("/obras/{id}/painel", obra.getId()).with(usuario(pessoa, "VISUALIZAR_GASTOS")))
                    .andExpect(status().isForbidden());
        }
    }
    @Test void painelDoAdminSoAceitaMesQueJaAconteceu() throws Exception {
        var mesAtual = java.time.YearMonth.now().toString();
        mvc.perform(get("/obras/{id}/painel", obra.getId()).with(usuario(admin, "VISUALIZAR_GASTOS")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.periodo").value(mesAtual))
                .andExpect(jsonPath("$.meses[0]").value(mesAtual)).andExpect(jsonPath("$.total").value(100))
                .andExpect(jsonPath("$.reembolsos[0].falta").value(100)).andExpect(jsonPath("$.orcamento.valor").value(9000));
        mvc.perform(get("/obras/{id}/painel", obra.getId()).param("periodo", java.time.YearMonth.now().plusMonths(1).toString())
                .with(usuario(admin, "VISUALIZAR_GASTOS"))).andExpect(status().isBadRequest());
        mvc.perform(get("/obras/{id}/painel", obra.getId()).param("periodo", "maio").with(usuario(admin, "VISUALIZAR_GASTOS")))
                .andExpect(status().isBadRequest());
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
    @Test void edicaoDeGastoGravaHistoricoComQuemQuandoEOQueMudou() throws Exception {
        String corpo = "{\"descricao\":\"%s\",\"categoria\":\"Teste\",\"metodoPagamento\":\"REEMBOLSO\",\"etapa\":\"ETAPA 1\",\"valor\":%s,"
                + "\"dtGasto\":\"" + LocalDate.now() + "\",\"funcionarioId\":" + engenheiro.getId() + ",\"obraId\":" + obra.getId() + "}";
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(admin, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpo.formatted("Cimento", "150"))).andExpect(status().isOk());
        // Salvar sem mudar nada não cria entrada.
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(admin, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpo.formatted("Cimento", "150"))).andExpect(status().isOk());
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(engenheiro, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpo.formatted("Cimento CP-II", "150"))).andExpect(status().isOk());

        var consulta = usuario(admin, "VISUALIZAR_GASTOS");
        mvc.perform(get("/gastos/historico").param("obraId", obra.getId().toString()).with(consulta))
                .andExpect(status().isOk()).andExpect(jsonPath("$.itens.length()").value(2))
                .andExpect(jsonPath("$.truncado").value(false))
                .andExpect(jsonPath("$.itens[0].usuarioNome").value("ENGENHEIRO"))
                .andExpect(jsonPath("$.itens[0].alteracoes[0].campo").value("descricao"))
                .andExpect(jsonPath("$.itens[0].alteracoes[0].antes").value("Cimento"))
                .andExpect(jsonPath("$.itens[0].alteracoes[0].depois").value("Cimento CP-II"))
                .andExpect(jsonPath("$.itens[1].usuarioNome").value("ADMIN"))
                .andExpect(jsonPath("$.itens[1].alteracoes.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(2)))
                .andExpect(jsonPath("$.itens[1].alteracoes[?(@.campo == 'valor')].antes").value("100.00"))
                .andExpect(jsonPath("$.itens[1].alteracoes[?(@.campo == 'valor')].depois").value("150.00"));
        mvc.perform(get("/gastos/historico").param("obraId", obra.getId().toString()).param("usuarioId", admin.getId().toString()).with(consulta))
                .andExpect(jsonPath("$.itens.length()").value(1));
        mvc.perform(get("/gastos/historico").param("obraId", obra.getId().toString()).param("gastoId", gasto.getId().toString())
                        .param("to", LocalDate.now().minusDays(1).toString()).with(consulta))
                .andExpect(jsonPath("$.itens.length()").value(0));
        mvc.perform(get("/gastos/historico").param("obraId", obra.getId().toString()).param("from", LocalDate.now().toString()).with(consulta))
                .andExpect(jsonPath("$.itens.length()").value(2));
        mvc.perform(get("/gastos/historico/usuarios").param("obraId", obra.getId().toString()).with(consulta))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));
        // Sem acesso à obra, não há histórico.
        var outra = obras.saveAndFlush(new Obra());
        mvc.perform(get("/gastos/historico").param("obraId", outra.getId().toString()).with(usuario(engenheiro, "VISUALIZAR_GASTOS")))
                .andExpect(status().isForbidden());
    }
    @Test void restaurarVersaoAntigaVoltaOsCamposERegistraNovaEntrada() throws Exception {
        var criacao = new GastoHistorico(); criacao.setGasto(gasto); criacao.setTipo(GastoHistorico.CRIACAO);
        criacao.setUsuarioId(engenheiro.getId()); criacao.setUsuarioNome("ENGENHEIRO"); historicos.saveAndFlush(criacao);
        String corpo = "{\"descricao\":\"%s\",\"categoria\":\"Teste\",\"metodoPagamento\":\"REEMBOLSO\",\"etapa\":\"ETAPA 1\",\"valor\":%s,"
                + "\"dtGasto\":\"" + LocalDate.now() + "\",\"funcionarioId\":" + engenheiro.getId() + ",\"obraId\":" + obra.getId() + "}";
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(admin, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpo.formatted("Cimento", "150"))).andExpect(status().isOk());
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(engenheiro, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpo.formatted("Cimento CP-II", "180"))).andExpect(status().isOk());
        var consulta = usuario(admin, "VISUALIZAR_GASTOS");
        String lista = mvc.perform(get("/gastos/historico").param("obraId", obra.getId().toString()).with(consulta))
                .andReturn().getResponse().getContentAsString();
        Number editadoPorAdmin = com.jayway.jsonpath.JsonPath.read(lista, "$.itens[1].id");
        Number idCriacao = com.jayway.jsonpath.JsonPath.read(lista, "$.itens[2].id");

        // Sem EDITAR_GASTO não restaura.
        mvc.perform(post("/gastos/{id}/restaurar/{e}", gasto.getId(), editadoPorAdmin.longValue()).with(usuario(admin, "VISUALIZAR_GASTOS")).with(csrf()))
                .andExpect(status().isForbidden());
        // Versão logo depois da edição do admin: Cimento / 150.
        mvc.perform(post("/gastos/{id}/restaurar/{e}", gasto.getId(), editadoPorAdmin.longValue()).with(usuario(admin, "EDITAR_GASTO")).with(csrf()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.descricao").value("Cimento")).andExpect(jsonPath("$.valor").value(150.0));
        mvc.perform(get("/gastos/historico").param("obraId", obra.getId().toString()).with(consulta))
                .andExpect(jsonPath("$.itens.length()").value(4))
                .andExpect(jsonPath("$.itens[0].tipo").value("RESTAURACAO"))
                .andExpect(jsonPath("$.itens[0].restauradoDe.id").value(editadoPorAdmin.longValue()))
                .andExpect(jsonPath("$.itens[0].restauradoDe.usuarioNome").value("ADMIN"))
                .andExpect(jsonPath("$.itens[0].alteracoes[?(@.campo == 'valor')].depois").value("150.00"));
        // Restaurar de novo a mesma versão: já está nela.
        mvc.perform(post("/gastos/{id}/restaurar/{e}", gasto.getId(), editadoPorAdmin.longValue()).with(usuario(admin, "EDITAR_GASTO")).with(csrf()))
                .andExpect(status().isConflict());
        // Versão da criação: volta ao valor original (100) mesmo com várias edições depois.
        mvc.perform(post("/gastos/{id}/restaurar/{e}", gasto.getId(), idCriacao.longValue()).with(usuario(admin, "EDITAR_GASTO")).with(csrf()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.valor").value(100.0));
        // Entrada inexistente ou de outro gasto.
        mvc.perform(post("/gastos/{id}/restaurar/{e}", gasto.getId(), 999999).with(usuario(admin, "EDITAR_GASTO")).with(csrf()))
                .andExpect(status().isNotFound());
    }
    private String corpoGasto(String descricao, String valor) {
        return "{\"descricao\":\"" + descricao + "\",\"categoria\":\"Teste\",\"metodoPagamento\":\"REEMBOLSO\",\"etapa\":\"ETAPA 1\",\"valor\":" + valor
                + ",\"dtGasto\":\"" + LocalDate.now() + "\",\"funcionarioId\":" + engenheiro.getId() + ",\"obraId\":" + obra.getId() + "}";
    }
    @Test void versoesNumeradasComVigenciaEResumoDeEdicoesNaTabela() throws Exception {
        var criacao = new GastoHistorico(); criacao.setGasto(gasto); criacao.setTipo(GastoHistorico.CRIACAO);
        criacao.setUsuarioId(engenheiro.getId()); criacao.setUsuarioNome("ENGENHEIRO"); historicos.saveAndFlush(criacao);
        var intocado = new Gasto(); intocado.setObra(obra); intocado.setFuncionario(engenheiro); intocado.setMetodoPagamento("PIX");
        intocado.setValor(new BigDecimal("10.00")); intocado.setDtGasto(LocalDate.now()); gastos.saveAndFlush(intocado);
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(admin, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpoGasto("Cimento", "150"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.edicoes.versaoAtual").value(2)).andExpect(jsonPath("$.edicoes.quantidade").value(1));
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(engenheiro, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpoGasto("Cimento CP-II", "150"))).andExpect(status().isOk());

        var consulta = usuario(admin, "VISUALIZAR_GASTOS");
        mvc.perform(get("/gastos/historico").param("obraId", obra.getId().toString()).with(consulta))
                .andExpect(jsonPath("$.itens[0].versao").value(3)).andExpect(jsonPath("$.itens[0].vigenteAte").doesNotExist())
                .andExpect(jsonPath("$.itens[1].versao").value(2)).andExpect(jsonPath("$.itens[1].vigenteAte").isNotEmpty())
                .andExpect(jsonPath("$.itens[2].versao").value(1)).andExpect(jsonPath("$.itens[2].tipo").value("CRIACAO"));
        // Filtrar por usuário não muda a numeração: a versão continua sendo a do gasto.
        mvc.perform(get("/gastos/historico").param("obraId", obra.getId().toString()).param("usuarioId", admin.getId().toString()).with(consulta))
                .andExpect(jsonPath("$.itens.length()").value(1)).andExpect(jsonPath("$.itens[0].versao").value(2));

        mvc.perform(get("/gastos/paginado").param("obraId", obra.getId().toString()).with(consulta))
                .andExpect(jsonPath("$.content.length()").value(2))
                .andExpect(jsonPath("$.content[?(@.id == " + gasto.getId() + ")].edicoes.versaoAtual").value(3))
                .andExpect(jsonPath("$.content[?(@.id == " + gasto.getId() + ")].edicoes.quantidade").value(2))
                .andExpect(jsonPath("$.content[?(@.id == " + gasto.getId() + ")].edicoes.ultimaPor").value("ENGENHEIRO"))
                .andExpect(jsonPath("$.content[?(@.id == " + intocado.getId() + ")].edicoes").isEmpty());
        mvc.perform(get("/gastos/paginado").param("obraId", obra.getId().toString()).param("editados", "true").with(consulta))
                .andExpect(jsonPath("$.totalElements").value(1)).andExpect(jsonPath("$.content[0].id").value(gasto.getId()));
    }
    @Test void periodoDeEdicaoBloqueiaEquipeForaDoPrazoMasNaoOAdmin() throws Exception {
        String url = "/obras/{id}/periodo-edicao-gastos";
        String encerrado = "{\"inicio\":\"" + LocalDate.now().minusDays(10) + "\",\"fim\":\"" + LocalDate.now().minusDays(1) + "\"}";
        // Só o admin define; datas invertidas são recusadas.
        mvc.perform(put(url, obra.getId()).with(usuario(engenheiro, "VISUALIZAR_GASTOS")).with(csrf()).contentType("application/json").content(encerrado))
                .andExpect(status().isForbidden());
        mvc.perform(put(url, obra.getId()).with(usuario(admin, "VISUALIZAR_GASTOS")).with(csrf()).contentType("application/json")
                .content("{\"inicio\":\"" + LocalDate.now() + "\",\"fim\":\"" + LocalDate.now().minusDays(1) + "\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(put(url, obra.getId()).with(usuario(admin, "VISUALIZAR_GASTOS")).with(csrf()).contentType("application/json").content(encerrado))
                .andExpect(status().isOk()).andExpect(jsonPath("$.aberto").value(false)).andExpect(jsonPath("$.definido").value(true));
        mvc.perform(get(url, obra.getId()).with(usuario(engenheiro, "VISUALIZAR_GASTOS")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.aberto").value(false))
                .andExpect(jsonPath("$.fim").value(LocalDate.now().minusDays(1).toString()));

        // Fora do período: a equipe não edita nem exclui; o admin edita e fica no histórico.
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(engenheiro, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpoGasto("Areia", "120"))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("terminou em")));
        mvc.perform(delete("/gastos/{id}", gasto.getId()).with(usuario(engenheiro, "DELETAR_GASTO")).with(csrf()))
                .andExpect(status().isConflict());
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(admin, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpoGasto("Areia", "120"))).andExpect(status().isOk());
        // Lançar gasto novo não depende do período.
        mvc.perform(post("/gastos").with(usuario(engenheiro, "CRIAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpoGasto("Brita", "40"))).andExpect(status().isCreated());

        // Período ainda não aberto.
        mvc.perform(put(url, obra.getId()).with(usuario(admin, "VISUALIZAR_GASTOS")).with(csrf()).contentType("application/json")
                .content("{\"inicio\":\"" + LocalDate.now().plusDays(2) + "\",\"fim\":null}")).andExpect(jsonPath("$.aberto").value(false));
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(engenheiro, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpoGasto("Areia fina", "120"))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("só abre em")));

        // Sem limite de novo: a equipe volta a editar.
        mvc.perform(put(url, obra.getId()).with(usuario(admin, "VISUALIZAR_GASTOS")).with(csrf()).contentType("application/json")
                .content("{\"inicio\":null,\"fim\":null}")).andExpect(jsonPath("$.aberto").value(true)).andExpect(jsonPath("$.definido").value(false));
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(engenheiro, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpoGasto("Areia fina", "120"))).andExpect(status().isOk());
    }
    @Test void painelResumeAsEdicoesDoMes() throws Exception {
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(admin, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpoGasto("Cimento", "150"))).andExpect(status().isOk());
        mvc.perform(put("/gastos/{id}", gasto.getId()).with(usuario(engenheiro, "EDITAR_GASTO")).with(csrf()).contentType("application/json")
                .content(corpoGasto("Cimento", "130"))).andExpect(status().isOk());
        mvc.perform(get("/obras/{id}/painel", obra.getId()).with(usuario(admin, "VISUALIZAR_GASTOS")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.edicoes.gastosEditados").value(1))
                .andExpect(jsonPath("$.edicoes.quantidade").value(2))
                .andExpect(jsonPath("$.edicoes.diferencaValor").value(30))
                .andExpect(jsonPath("$.edicoes.recentes[0].usuarioNome").value("ENGENHEIRO"))
                .andExpect(jsonPath("$.edicoes.recentes[0].campos[0]").value("Valor"))
                .andExpect(jsonPath("$.edicoes.recentes[0].versao").value(3))
                .andExpect(jsonPath("$.edicoes.periodoEdicao.definido").value(false))
                .andExpect(jsonPath("$.edicoes.periodoEdicao.aberto").value(true));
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