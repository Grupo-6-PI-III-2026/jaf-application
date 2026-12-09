package com.jaf.application;

import com.jaf.application.config.GerenciadorTokenJwt;
import com.jaf.application.enums.Cargo;
import com.jaf.application.enums.FuncaoObra;
import com.jaf.application.model.AlocacaoObra;
import com.jaf.application.model.Funcionario;
import com.jaf.application.model.Obra;
import com.jaf.application.repository.AlocacaoObraRepository;
import com.jaf.application.repository.FuncionarioRepository;
import com.jaf.application.repository.ObraRepository;
import com.jaf.application.repository.PresencaRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Controle de presença por pessoa: um local por dia (obra, atestado ou folga) e total de diárias por obra. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:presencapessoa;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver", "spring.datasource.username=sa", "spring.datasource.password=",
        "spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop", "app.seed.enabled=false",
        "spring.rabbitmq.listener.simple.auto-startup=false"
})
@AutoConfigureMockMvc
@Transactional
class PresencaPessoaApiTest {
    private static final String[] TODAS = {"VISUALIZAR_PRESENCAS", "REGISTRAR_PRESENCA", "EDITAR_PRESENCA", "DELETAR_PRESENCA"};

    @MockitoBean GerenciadorTokenJwt tokenJwt;
    @Autowired MockMvc mvc;
    @Autowired FuncionarioRepository funcionarios;
    @Autowired ObraRepository obras;
    @Autowired AlocacaoObraRepository alocacoes;
    @Autowired PresencaRepository presencas;

    Funcionario admin, gerente, pessoa, estranho;
    Obra obraA, obraB;
    LocalDate dia1, dia2, dia3, dia4;

    private Funcionario novo(String email, Cargo cargo) {
        var f = new Funcionario();
        f.setEmail(email);
        f.setNome(email.substring(0, email.indexOf('@')));
        f.setCargoGlobal(cargo);
        return funcionarios.saveAndFlush(f);
    }

    private Obra novaObra(String titulo) {
        var obra = new Obra();
        obra.setTitulo(titulo);
        obra.setOrcamento("1000");
        return obras.saveAndFlush(obra);
    }

    private void alocar(Funcionario f, Obra o) {
        var a = new AlocacaoObra();
        a.setFuncionario(f);
        a.setObra(o);
        a.setCargo(FuncaoObra.PEDREIRO);
        a.setDtInicio(LocalDate.now().minusDays(60));
        alocacoes.saveAndFlush(a);
    }

    private org.springframework.test.web.servlet.request.RequestPostProcessor como(Funcionario f) {
        return user(f.getEmail()).authorities(Arrays.stream(TODAS).map(SimpleGrantedAuthority::new).toList());
    }

    private String corpo(LocalDate data, String tipo, Long obraId) {
        return "{\"registros\":[{\"data\":\"" + data + "\",\"tipo\":\"" + tipo + "\""
                + (obraId == null ? "" : ",\"obraId\":" + obraId) + "}]}";
    }

    private void lancar(Funcionario autor, LocalDate data, String tipo, Long obraId) throws Exception {
        mvc.perform(put("/presencas/funcionario/{id}/registros", pessoa.getId()).with(como(autor)).with(csrf())
                .contentType("application/json").content(corpo(data, tipo, obraId))).andExpect(status().isNoContent());
    }

    @BeforeEach
    void preparar() {
        admin = novo("admin@test.invalid", Cargo.ADMIN);
        gerente = novo("gerente@test.invalid", Cargo.ENGENHEIRO);
        pessoa = novo("pedreiro@test.invalid", Cargo.ENGENHEIRO);
        estranho = novo("estranho@test.invalid", Cargo.ENGENHEIRO);
        obraA = novaObra("Obra A");
        obraB = novaObra("Obra B");
        alocar(pessoa, obraA);
        alocar(pessoa, obraB);
        alocar(gerente, obraA);
        alocar(estranho, novaObra("Obra C"));
        var hoje = LocalDate.now();
        dia1 = hoje.minusDays(10);
        dia2 = hoje.minusDays(9);
        dia3 = hoje.minusDays(8);
        dia4 = hoje.minusDays(7);
    }

    @Test
    void totalizaDiariasPorObraContandoAtestadoENaoContandoFolga() throws Exception {
        lancar(admin, dia1, "TRABALHO", obraA.getId());
        lancar(admin, dia2, "TRABALHO", obraB.getId());
        lancar(admin, dia3, "ATESTADO", null);
        lancar(admin, dia4, "FOLGA", null);

        mvc.perform(get("/presencas/funcionario/{id}/resumo", pessoa.getId()).param("from", dia1.toString()).param("to", dia4.toString())
                        .with(como(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resumo.diarias").value(3))
                .andExpect(jsonPath("$.resumo.atestados").value(1))
                .andExpect(jsonPath("$.resumo.folgas").value(1))
                .andExpect(jsonPath("$.resumo.porObra.length()").value(2))
                .andExpect(jsonPath("$.dias[0].tipo").value("TRABALHO"))
                .andExpect(jsonPath("$.dias[0].obraTitulo").value("Obra A"))
                .andExpect(jsonPath("$.obras.length()").value(2));
    }

    @Test
    void umLocalPorDiaTrocarDeObraSubstituiORegistro() throws Exception {
        lancar(admin, dia1, "TRABALHO", obraA.getId());
        lancar(admin, dia1, "TRABALHO", obraB.getId());
        assertEquals(1, presencas.findByFuncionarioIdAndDataBetween(pessoa.getId(), dia1, dia1).size());

        lancar(admin, dia1, "FOLGA", null);
        assertEquals(0, presencas.findByFuncionarioIdAndDataBetween(pessoa.getId(), dia1, dia1).size());

        lancar(admin, dia1, "LIMPAR", null);
        mvc.perform(get("/presencas/funcionario/{id}/resumo", pessoa.getId()).param("from", dia1.toString()).param("to", dia1.toString())
                        .with(como(admin)))
                .andExpect(jsonPath("$.resumo.folgas").value(0))
                .andExpect(jsonPath("$.dias[0].tipo").value(org.hamcrest.Matchers.not("FOLGA")));
    }

    @Test
    void obraNaoPermiteMarcarPresencaDeQuemEstaDeFolgaOuEmOutraObra() throws Exception {
        lancar(admin, dia1, "FOLGA", null);
        lancar(admin, dia2, "TRABALHO", obraB.getId());
        for (LocalDate dia : List.of(dia1, dia2)) {
            mvc.perform(put("/presencas/obra/{id}/registros", obraA.getId()).with(como(admin)).with(csrf()).contentType("application/json")
                            .content("{\"registros\":[{\"data\":\"" + dia + "\",\"funcionarioId\":" + pessoa.getId() + ",\"presente\":true}]}"))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.message").value(containsString("por pessoa")));
        }
        // No quadro da obra, o dia ocupado deixa de ser pendência.
        mvc.perform(get("/presencas/obra/{id}/resumo", obraA.getId()).param("from", dia1.toString()).param("to", dia2.toString())
                        .with(como(admin)))
                .andExpect(jsonPath("$.colaboradores[?(@.funcionarioId == " + pessoa.getId() + ")].dias[0].status").value("FOLGA"))
                .andExpect(jsonPath("$.colaboradores[?(@.funcionarioId == " + pessoa.getId() + ")].dias[1].status").value("OUTRA_OBRA"));
    }

    @Test
    void recusaObraSemAlocacaoDiaFuturoEPessoaForaDoEscopo() throws Exception {
        var semAlocacao = novaObra("Obra D");
        mvc.perform(put("/presencas/funcionario/{id}/registros", pessoa.getId()).with(como(admin)).with(csrf())
                        .contentType("application/json").content(corpo(dia1, "TRABALHO", semAlocacao.getId())))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message").value(containsString("não está alocado")));
        mvc.perform(put("/presencas/funcionario/{id}/registros", pessoa.getId()).with(como(admin)).with(csrf())
                        .contentType("application/json").content(corpo(LocalDate.now().plusDays(1), "FOLGA", null)))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/presencas/funcionario/{id}/registros", pessoa.getId()).with(como(admin)).with(csrf())
                        .contentType("application/json").content(corpo(dia1, "TRABALHO", null)))
                .andExpect(status().isBadRequest());
        // Quem não gerencia nenhuma obra da pessoa não a enxerga nem lança nada para ela.
        mvc.perform(get("/presencas/funcionario/{id}/resumo", pessoa.getId()).param("from", dia1.toString()).param("to", dia4.toString())
                .with(como(estranho))).andExpect(status().isForbidden());
        mvc.perform(put("/presencas/funcionario/{id}/registros", pessoa.getId()).with(como(estranho)).with(csrf())
                .contentType("application/json").content(corpo(dia1, "FOLGA", null))).andExpect(status().isForbidden());
    }

    @Test
    void listaSoPessoasDasObrasDoUsuario() throws Exception {
        mvc.perform(get("/presencas/funcionarios").with(como(admin))).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3));
        mvc.perform(get("/presencas/funcionarios").with(como(gerente))).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
    }
}
