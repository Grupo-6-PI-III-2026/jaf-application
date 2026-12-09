package com.jaf.application.repository;

import com.jaf.application.model.DiaEspecial;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

public interface DiaEspecialRepository extends JpaRepository<DiaEspecial, Long> {
    List<DiaEspecial> findByFuncionarioIdAndDataBetween(Long funcionarioId, LocalDate from, LocalDate to);

    List<DiaEspecial> findByFuncionarioIdInAndDataBetween(Collection<Long> funcionarioIds, LocalDate from, LocalDate to);
}
