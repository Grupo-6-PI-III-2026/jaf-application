package com.jaf.application.controller;

import com.jaf.application.dto.PresencaDiaRequest;
import com.jaf.application.dto.PresencaDto;
import com.jaf.application.dto.PresencaRegistrosRequest;
import com.jaf.application.dto.PresencaResumoDto;
import com.jaf.application.dto.PresencaListarDto;
import com.jaf.application.dto.PresencaResponseDto;
import com.jaf.application.service.PresencaService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;

@RestController
@RequestMapping("/presencas")
@SecurityRequirement(name = "Bearer")
public class PresencaController {
    private final PresencaService presencaService;

    public PresencaController(PresencaService presencaService) {
        this.presencaService = presencaService;
    }

    @PostMapping
    @PreAuthorize("hasAuthority('REGISTRAR_PRESENCA')")
    public ResponseEntity<PresencaResponseDto> criar(@Valid @RequestBody PresencaDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(presencaService.criar(dto));
    }

    @GetMapping("/obra/{obraId}/data/{data}")
    @PreAuthorize("hasAuthority('VISUALIZAR_PRESENCAS')")
    public ResponseEntity<List<PresencaListarDto>> listarPorObraEData(
            @PathVariable Long obraId,
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate data,
            @RequestParam(required = false) Long funcionarioId) {
        return ResponseEntity.ok(presencaService.listarPorObraEData(obraId, data).stream()
                .filter(p -> funcionarioId == null || funcionarioId.equals(p.getFuncionarioId())).toList());
    }

    @GetMapping("/obra/{obraId}/periodo")
    @PreAuthorize("hasAuthority('VISUALIZAR_PRESENCAS')")
    public ResponseEntity<List<PresencaListarDto>> listarPorObraEPeriodo(
            @PathVariable Long obraId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) Long funcionarioId) {
        return ResponseEntity.ok(presencaService.listarPorObraEPeriodo(obraId, from, to).stream()
                .filter(p -> funcionarioId == null || funcionarioId.equals(p.getFuncionarioId())).toList());
    }

    /** Quadro da obra no período (dia, semana, mês...): status de cada colaborador em cada dia. */
    @GetMapping("/obra/{obraId}/resumo")
    @PreAuthorize("hasAuthority('VISUALIZAR_PRESENCAS')")
    public ResponseEntity<PresencaResumoDto> resumir(
            @PathVariable Long obraId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(presencaService.resumir(obraId, from, to));
    }

    /**
     * Define presente/ausente de colaboradores em um ou mais dias (célula, dia da equipe ou mês inteiro).
     * Idempotente e atômica. Criar exige REGISTRAR_PRESENCA; mudar um registro existente exige EDITAR_PRESENCA.
     */
    @PutMapping("/obra/{obraId}/registros")
    @PreAuthorize("hasAnyAuthority('REGISTRAR_PRESENCA', 'EDITAR_PRESENCA')")
    public ResponseEntity<Void> registrar(
            @PathVariable Long obraId,
            @Valid @RequestBody PresencaRegistrosRequest request) {
        presencaService.registrar(obraId, request);
        return ResponseEntity.noContent().build();
    }

    /** Mesmo que {@code PUT /obra/{obraId}/registros}, para um único dia. */
    @PutMapping("/obra/{obraId}/dia/{data}")
    @PreAuthorize("hasAnyAuthority('REGISTRAR_PRESENCA', 'EDITAR_PRESENCA')")
    public ResponseEntity<Void> registrarDia(
            @PathVariable Long obraId,
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate data,
            @Valid @RequestBody PresencaDiaRequest request) {
        presencaService.registrarDia(obraId, data, request);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('VISUALIZAR_PRESENCAS')")
    public ResponseEntity<PresencaResponseDto> buscarPorId(@PathVariable Long id) {
        return ResponseEntity.ok(presencaService.buscarPorId(id));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('EDITAR_PRESENCA')")
    public ResponseEntity<PresencaResponseDto> atualizar(
            @PathVariable Long id,
            @Valid @RequestBody PresencaDto dto) {
        return ResponseEntity.ok(presencaService.atualizar(id, dto));
    }

    @PatchMapping("/{id}/alternar")
    @PreAuthorize("hasAuthority('EDITAR_PRESENCA')")
    public ResponseEntity<Void> alternarPresenca(@PathVariable Long id) {
        presencaService.alternarPresenca(id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAuthority('DELETAR_PRESENCA')")
    public ResponseEntity<Void> deletar(@PathVariable Long id) {
        presencaService.deletar(id);
        return ResponseEntity.noContent().build();
    }
}
