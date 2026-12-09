package com.jaf.application.repository;

import com.jaf.application.model.GastoHistorico;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;

public interface GastoHistoricoRepository extends JpaRepository<GastoHistorico, Long> {

    /**
     * Histórico dos gastos de uma obra, do mais recente para o mais antigo. Os filtros opcionais usam 0 como
     * "todos" (e datas-limite) porque o PostgreSQL não tipa um parâmetro nulo testado com "is null".
     */
    @EntityGraph(attributePaths = {"gasto"})
    @Query("""
            select h from GastoHistorico h join h.gasto g
            where g.obra.id = :obraId
              and (:gastoId = 0 or g.id = :gastoId)
              and (:usuarioId = 0 or h.usuarioId = :usuarioId)
              and h.criadoEm >= :de and h.criadoEm < :ate
            order by h.criadoEm desc, h.id desc
            """)
    List<GastoHistorico> buscar(@Param("obraId") Long obraId, @Param("gastoId") Long gastoId,
                                @Param("usuarioId") Long usuarioId, @Param("de") LocalDateTime de,
                                @Param("ate") LocalDateTime ate, Pageable pagina);

    /** Entradas de um gasto posteriores a uma entrada, da mais nova para a mais antiga (para desfazê-las em ordem). */
    List<GastoHistorico> findByGastoIdAndIdGreaterThanOrderByIdDesc(Long gastoId, Long id);

    /** Quem já alterou gastos desta obra (para o filtro por usuário). */
    @Query("""
            select h.usuarioId as id, max(h.usuarioNome) as nome from GastoHistorico h join h.gasto g
            where g.obra.id = :obraId and h.usuarioId is not null
            group by h.usuarioId
            order by max(h.usuarioNome)
            """)
    List<Editor> editores(@Param("obraId") Long obraId);

    interface Editor {
        Long getId();
        String getNome();
    }
}
