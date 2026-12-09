package com.jaf.application.controller;

import com.jaf.application.dto.PainelObraResponse;
import com.jaf.application.service.PainelObraService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/obras/{id}/painel")
@SecurityRequirement(name = "Bearer")
public class PainelObraController {
    private final PainelObraService service;

    public PainelObraController(PainelObraService service) { this.service = service; }

    /** @param periodo "AAAA-MM" para um mês, "obra" para a obra toda; sem ele, abre no mês mais recente com gasto. */
    @GetMapping
    @PreAuthorize("hasAuthority('VISUALIZAR_GASTOS') and @acessoObraService.podeVerObra(#id)")
    public PainelObraResponse buscar(@PathVariable Long id, @RequestParam(required = false) String periodo) {
        return service.buscar(id, periodo);
    }
}
