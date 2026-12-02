package com.jaf.application.controller;

import com.jaf.application.dto.NotaFiscalResponse;
import com.jaf.application.service.NotaFiscalService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@RestController
@SecurityRequirement(name = "Bearer")
public class NotaFiscalController {
    private final NotaFiscalService service;
    public NotaFiscalController(NotaFiscalService service) { this.service = service; }

    @PostMapping(value = "/gastos/{gastoId}/notas-fiscais", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyAuthority('CRIAR_GASTO','EDITAR_GASTO')")
    public ResponseEntity<NotaFiscalResponse> anexar(@PathVariable Long gastoId,
            @RequestParam("arquivo") MultipartFile arquivo,
            @RequestParam(required = false) String numero,
            @RequestParam(required = false) String cnpjEmitente,
            @RequestParam(required = false) BigDecimal valor,
            @RequestParam(required = false) LocalDate dataEmissao) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.anexar(gastoId, arquivo, numero, cnpjEmitente, valor, dataEmissao));
    }

    /** Anexa como nota o arquivo já enviado na leitura por OCR (sem novo upload). */
    @PostMapping("/gastos/{gastoId}/notas-fiscais/ocr")
    @PreAuthorize("hasAnyAuthority('CRIAR_GASTO','EDITAR_GASTO')")
    public ResponseEntity<NotaFiscalResponse> anexarDoOcr(@PathVariable Long gastoId,
                                                          @Valid @RequestBody NotaDoOcrRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.anexarDoOcr(gastoId, request.ocrJobId(),
                request.numero(), request.cnpjEmitente(), request.valor(), request.dataEmissao()));
    }

    @GetMapping("/gastos/{gastoId}/notas-fiscais")
    @PreAuthorize("hasAuthority('VISUALIZAR_GASTOS')")
    public List<NotaFiscalResponse> listar(@PathVariable Long gastoId) { return service.listar(gastoId); }

    /** URL temporária do arquivo; o navegador abre direto do armazenamento (S3 ou rota local assinada). */
    @GetMapping("/notas-fiscais/{id}/url")
    @PreAuthorize("hasAuthority('VISUALIZAR_GASTOS')")
    public UrlArquivo url(@PathVariable Long id) {
        return new UrlArquivo(service.url(id));
    }

    @DeleteMapping("/notas-fiscais/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> deletar(@PathVariable Long id) {
        service.deletar(id);
        return ResponseEntity.noContent().build();
    }

    public record NotaDoOcrRequest(@NotBlank @Size(max = 36) String ocrJobId,
                                   @Size(max = 60) String numero,
                                   @Size(max = 18) String cnpjEmitente,
                                   BigDecimal valor,
                                   LocalDate dataEmissao) {}

    public record UrlArquivo(String url) {}
}
