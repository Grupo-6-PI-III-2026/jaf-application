package com.jaf.application.repository;

import com.jaf.application.model.NotaFiscal;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface NotaFiscalRepository extends JpaRepository<NotaFiscal, Long> {
    List<NotaFiscal> findByGastoIdOrderByIdAsc(Long gastoId);
    boolean existsByGastoIdAndSha256(Long gastoId, String sha256);
    /** Cada nota pertence a um único gasto: o mesmo arquivo não pode estar em dois gastos. */
    boolean existsBySha256(String sha256);
    boolean existsByCnpjEmitenteAndNumero(String cnpjEmitente, String numero);
}
