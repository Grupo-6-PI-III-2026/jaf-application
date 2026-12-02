package com.jaf.application.repository;

import com.jaf.application.enums.Cargo;
import com.jaf.application.model.Funcionario;
import com.jaf.application.model.Gasto;
import com.jaf.application.model.Obra;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** A busca de gastos ignora maiúsculas e acentos e trata % e _ como texto comum. */
@DataJpaTest(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"}, showSql = false)
class GastoFiltroBuscaTest {
    @Autowired GastoRepository gastos;
    @Autowired ObraRepository obras;
    @Autowired FuncionarioRepository funcionarios;

    private void gasto(Obra obra, Funcionario pessoa, String descricao, String categoria, String metodo) {
        var gasto = new Gasto();
        gasto.setObra(obra); gasto.setFuncionario(pessoa);
        gasto.setValor(new BigDecimal("10.00")); gasto.setDtGasto(LocalDate.of(2026, 3, 1));
        gasto.setEtapa("ETAPA 1"); gasto.setDescricao(descricao); gasto.setCategoria(categoria);
        gasto.setMetodoPagamento(metodo);
        gastos.saveAndFlush(gasto);
    }

    private long buscar(String termo) {
        return gastos.count(GastoFiltro.busca(termo));
    }

    @Test void buscaIgnoraAcentoCaixaECuringas() {
        var pessoa = new Funcionario(); pessoa.setNome("José Ângelo"); pessoa.setEmail(UUID.randomUUID() + "@test.invalid"); pessoa.setCargoGlobal(Cargo.ADMIN);
        pessoa = funcionarios.saveAndFlush(pessoa);
        var obra = obras.saveAndFlush(new Obra());
        gasto(obra, pessoa, "Material elétrico", "Mão de Obra", "CARTAO_DEBITO");
        gasto(obra, pessoa, "Demolição", "Demolição", "PIX");

        assertEquals(1, buscar("eletrico"));      // sem acento acha com acento
        assertEquals(1, buscar("ELÉTRICO"));      // com acento e maiúsculas
        assertEquals(1, buscar("mao de obra"));   // categoria
        assertEquals(1, buscar("demolicao"));     // cedilha e til
        assertEquals(2, buscar("jose angelo"));   // nome do funcionário
        assertEquals(1, buscar("cartao_debito")); // "_" literal
        assertEquals(0, buscar("%"));             // curinga não casa tudo
        assertEquals(2, buscar("   "));           // vazio = sem filtro
    }
}
