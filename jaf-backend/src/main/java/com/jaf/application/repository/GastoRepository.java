package com.jaf.application.repository;

import com.jaf.application.model.Gasto;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

public interface GastoRepository extends JpaRepository<Gasto, Long>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<Gasto> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select g from Gasto g where g.id = :id")
    java.util.Optional<Gasto> buscarParaAtualizar(Long id);
    // Evita uma consulta por funcionário/obra ao montar as listas (N+1).
    @EntityGraph(attributePaths = {"funcionario", "obra"})
    List<Gasto> findByObraId(Long obraId);
    boolean existsByFuncionarioId(Long funcionarioId);
    @EntityGraph(attributePaths = {"funcionario", "obra"})
    List<Gasto> findByObraIdIn(Collection<Long> obraIds);

    @Override
    @EntityGraph(attributePaths = {"funcionario", "obra"})
    List<Gasto> findAll(Specification<Gasto> spec);

    @Override
    @EntityGraph(attributePaths = {"funcionario", "obra"})
    Page<Gasto> findAll(Specification<Gasto> spec, Pageable pageable);

    @Override
    @EntityGraph(attributePaths = {"funcionario", "obra"})
    List<Gasto> findAll();
    List<Gasto> findByObraIdAndEtapa(Long obraId, String etapa);
    List<Gasto> findByObraIdAndMetodoPagamento(Long obraId, String metodoPagamento);
    List<Gasto> findByObraIdAndReembolsavelTrue(Long obraId);
    List<Gasto> findByObraIdAndReembolsoConcluidoIsNotNull(Long obraId);

    @EntityGraph(attributePaths = {"funcionario", "obra"})
    Page<Gasto> findByObraId(Long obraId, Pageable pageable);
    @EntityGraph(attributePaths = {"funcionario", "obra"})
    Page<Gasto> findByObraIdIn(Collection<Long> obraIds, Pageable pageable);
    Page<Gasto> findByObraIdAndCategoria(Long obraId, String categoria, Pageable pageable);
    Page<Gasto> findByObraIdAndMetodoPagamento(Long obraId, String metodoPagamento, Pageable pageable);

    @org.springframework.data.jpa.repository.Query("select coalesce(sum(g.valor), 0) from Gasto g where g.obra.id = :obraId")
    BigDecimal somarPorObra(@Param("obraId") Long obraId);

    // ---------- Painel de fechamento da obra ----------

    /** Soma e contagem de um grupo (forma de pagamento, categoria...). */
    interface TotalAgrupado {
        String getChave();
        BigDecimal getTotal();
        long getQuantidade();
    }

    interface TotalPorFuncionario {
        Long getFuncionarioId();
        String getNome();
        BigDecimal getTotal();
        long getQuantidade();
    }

    interface TotalPorMes {
        int getAno();
        int getMes();
        BigDecimal getTotal();
    }

    String FILTRO_PAINEL = "g.obra.id = :obraId and g.dtGasto >= :de and g.dtGasto <= :ate";
    String REEMBOLSAVEL = "(g.reembolsavel = true or upper(trim(g.metodoPagamento)) = 'REEMBOLSO')";

    @org.springframework.data.jpa.repository.Query("""
            select extract(year from g.dtGasto) as ano, extract(month from g.dtGasto) as mes, sum(g.valor) as total
            from Gasto g where g.obra.id = :obraId
            group by extract(year from g.dtGasto), extract(month from g.dtGasto)
            """)
    List<TotalPorMes> totaisPorMes(@Param("obraId") Long obraId);

    @org.springframework.data.jpa.repository.Query("select coalesce(sum(g.valor), 0) from Gasto g where g.obra.id = :obraId and g.dtGasto <= :ate")
    BigDecimal somarAte(@Param("obraId") Long obraId, @Param("ate") LocalDate ate);

    @org.springframework.data.jpa.repository.Query("select g.metodoPagamento as chave, sum(g.valor) as total, count(g) as quantidade from Gasto g where "
            + FILTRO_PAINEL + " group by g.metodoPagamento")
    List<TotalAgrupado> totaisPorPagamento(@Param("obraId") Long obraId, @Param("de") LocalDate de, @Param("ate") LocalDate ate);

    @org.springframework.data.jpa.repository.Query("select g.categoria as chave, sum(g.valor) as total, count(g) as quantidade from Gasto g where "
            + FILTRO_PAINEL + " group by g.categoria")
    List<TotalAgrupado> totaisPorCategoria(@Param("obraId") Long obraId, @Param("de") LocalDate de, @Param("ate") LocalDate ate);

    String SOMA_POR_FUNCIONARIO = "select g.funcionario.id as funcionarioId, g.funcionario.nome as nome, sum(g.valor) as total, "
            + "count(g) as quantidade from Gasto g where ";

    @org.springframework.data.jpa.repository.Query(SOMA_POR_FUNCIONARIO + FILTRO_PAINEL + " group by g.funcionario.id, g.funcionario.nome")
    List<TotalPorFuncionario> totaisPorFuncionario(@Param("obraId") Long obraId, @Param("de") LocalDate de, @Param("ate") LocalDate ate);

    /** Só os gastos que o funcionário pagou do próprio bolso (a reembolsar). */
    @org.springframework.data.jpa.repository.Query(SOMA_POR_FUNCIONARIO + FILTRO_PAINEL + " and " + REEMBOLSAVEL
            + " group by g.funcionario.id, g.funcionario.nome")
    List<TotalPorFuncionario> reembolsaveisPorFuncionario(@Param("obraId") Long obraId, @Param("de") LocalDate de, @Param("ate") LocalDate ate);

    interface TotalPorObra {
        Long getObraId();
        BigDecimal getTotal();
    }

    interface PessoaDoGasto {
        Long getId();
        String getNome();
    }

    @org.springframework.data.jpa.repository.Query("""
            select g.obra.id as obraId, sum(g.valor) as total from Gasto g
            where g.obra.id in :obraIds group by g.obra.id
            """)
    List<TotalPorObra> totaisPorObra(@Param("obraIds") Collection<Long> obraIds);

    @org.springframework.data.jpa.repository.Query("""
            select distinct g.funcionario.id as id, g.funcionario.nome as nome from Gasto g
            where g.obra.id = :obraId
            """)
    List<PessoaDoGasto> pessoasComGastoNaObra(@Param("obraId") Long obraId);
}