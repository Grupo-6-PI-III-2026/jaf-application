package com.jaf.application.controller;

import com.jaf.application.dto.PeriodoEdicaoGastoResponse;
import com.jaf.application.service.PeriodoEdicaoGastoService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/** Período em que a equipe pode alterar os gastos de uma obra. Consultar: quem vê os gastos; definir: só ADMIN. */
@RestController
@RequestMapping("/obras/{id}/periodo-edicao-gastos")
@SecurityRequirement(name = "Bearer")
public class PeriodoEdicaoGastoController {
    private final PeriodoEdicaoGastoService service;

    public PeriodoEdicaoGastoController(PeriodoEdicaoGastoService service) { this.service = service; }

    @GetMapping
    @PreAuthorize("hasAuthority('VISUALIZAR_GASTOS') and @acessoObraService.podeVerObra(#id)")
    public PeriodoEdicaoGastoResponse consultar(@PathVariable Long id) {
        return service.consultar(id);
    }

    @PutMapping
    @PreAuthorize("hasAuthority('VISUALIZAR_GASTOS')")
    public PeriodoEdicaoGastoResponse definir(@PathVariable Long id, @RequestBody PeriodoEdicaoGastoResponse.Request pedido) {
        return service.definir(id, pedido);
    }
}
