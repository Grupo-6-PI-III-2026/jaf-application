package com.jaf.application.service;

import com.jaf.application.armazenamento.ArquivoService;
import com.jaf.application.armazenamento.TipoArquivo;
import com.jaf.application.dto.NotaFiscalResponse;
import com.jaf.application.exceptions.BadRequest;
import com.jaf.application.exceptions.Conflict;
import com.jaf.application.exceptions.NotFoundException;
import com.jaf.application.model.Funcionario;
import com.jaf.application.model.Gasto;
import com.jaf.application.model.NotaFiscal;
import com.jaf.application.model.OcrProcessamento;
import com.jaf.application.repository.FuncionarioRepository;
import com.jaf.application.repository.GastoRepository;
import com.jaf.application.repository.NotaFiscalRepository;
import com.jaf.application.repository.OcrProcessamentoRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.List;

/**
 * Notas fiscais de um gasto. Um gasto pode ter várias notas, mas cada nota pertence a um único gasto:
 * o mesmo arquivo (hash) e a mesma nota (CNPJ do emitente + número) não podem ser anexados a outro gasto.
 * Os arquivos ficam no armazenamento configurado (S3 na AWS, disco local em desenvolvimento).
 */
@Service
public class NotaFiscalService {
    private static final long LIMITE_BYTES = 10L * 1024 * 1024;
    private static final String PASTA = "notas";

    private final NotaFiscalRepository notas;
    private final GastoRepository gastos;
    private final FuncionarioRepository funcionarios;
    private final OcrProcessamentoRepository processamentos;
    private final ArquivoService arquivos;
    private final AcessoObraService acesso;

    public NotaFiscalService(NotaFiscalRepository notas, GastoRepository gastos,
                             FuncionarioRepository funcionarios, OcrProcessamentoRepository processamentos,
                             ArquivoService arquivos, AcessoObraService acesso) {
        this.notas = notas;
        this.gastos = gastos;
        this.funcionarios = funcionarios;
        this.processamentos = processamentos;
        this.arquivos = arquivos;
        this.acesso = acesso;
    }

    @Transactional
    public NotaFiscalResponse anexar(Long gastoId, MultipartFile arquivo, String numero,
                                     String cnpj, BigDecimal valor, LocalDate dataEmissao) {
        if (arquivo == null || arquivo.isEmpty()) throw new BadRequest("Arquivo inválido.");
        if (arquivo.getSize() > LIMITE_BYTES) throw new BadRequest("O arquivo deve ter no máximo 10 MB.");
        byte[] conteudo;
        try {
            conteudo = arquivo.getBytes();
        } catch (IOException ex) {
            throw new BadRequest("Não foi possível ler o arquivo.");
        }
        TipoArquivo tipo = tipoDe(conteudo);
        Dados dados = validar(gastoId, numero, cnpj, valor, dataEmissao, conteudo);
        String chave = arquivos.armazenar(conteudo, PASTA, TipoArquivo.NOTAS_FISCAIS);
        arquivos.removerSeReverter(chave);
        return salvar(dados, chave, nomeSeguro(arquivo.getOriginalFilename()), tipo, conteudo);
    }

    /** O arquivo enviado na leitura por OCR vira a nota do gasto, sem precisar enviá-lo de novo. */
    @Transactional
    public NotaFiscalResponse anexarDoOcr(Long gastoId, String ocrJobId, String numero,
                                          String cnpj, BigDecimal valor, LocalDate dataEmissao) {
        Funcionario usuario = acesso.atual();
        OcrProcessamento processamento = processamentos.findById(ocrJobId)
                .filter(p -> p.pertenceA(usuario.getId(), usuario.getEmail()))
                .orElseThrow(() -> new NotFoundException("Leitura da nota fiscal não encontrada."));
        if (processamento.getArquivoChave() == null) {
            throw new Conflict("A nota fiscal desta leitura já foi anexada a um gasto.");
        }
        byte[] conteudo;
        try {
            conteudo = arquivos.ler(processamento.getArquivoChave());
        } catch (RuntimeException ex) {
            throw new NotFoundException("O arquivo desta leitura não está mais disponível. Envie a nota novamente.");
        }
        TipoArquivo tipo = tipoDe(conteudo);
        Dados dados = validar(gastoId, numero, cnpj, valor, dataEmissao, conteudo);
        String chave = processamento.liberarArquivo();
        processamentos.save(processamento);
        return salvar(dados, chave, "nota-fiscal." + tipo.getExtensao(), tipo, conteudo);
    }

    @Transactional(readOnly = true)
    public List<NotaFiscalResponse> listar(Long gastoId) {
        Gasto gasto = gasto(gastoId);
        acesso.exigirObra(gasto.getObra().getId());
        return notas.findByGastoIdOrderByIdAsc(gastoId).stream().map(NotaFiscalResponse::from).toList();
    }

    /** URL temporária para abrir o arquivo (S3 pré-assinada ou rota local assinada). */
    @Transactional(readOnly = true)
    public String url(Long id) {
        NotaFiscal nota = notas.findById(id).orElseThrow(() -> new NotFoundException("Nota fiscal não encontrada."));
        acesso.exigirObra(nota.getGasto().getObra().getId());
        return arquivos.gerarUrl(nota.getArquivoChave());
    }

    @Transactional
    public void deletar(Long id) {
        NotaFiscal nota = notas.findById(id).orElseThrow(() -> new NotFoundException("Nota fiscal não encontrada."));
        acesso.exigirAdmin();
        notas.delete(nota);
        arquivos.removerAposCommit(nota.getArquivoChave());
    }

    private record Dados(Gasto gasto, Funcionario criador, String numero, String cnpj,
                         BigDecimal valor, LocalDate dataEmissao, String sha256) {}

    private Dados validar(Long gastoId, String numero, String cnpj, BigDecimal valor, LocalDate dataEmissao,
                          byte[] conteudo) {
        String cnpjNormalizado = normalizarCnpj(cnpj);
        if (cnpjNormalizado != null && !cnpjValido(cnpjNormalizado)) {
            throw new BadRequest("CNPJ do emitente inválido.");
        }
        String numeroNormalizado = trim(numero);
        Gasto gasto = gasto(gastoId);
        acesso.exigirObra(gasto.getObra().getId());
        Funcionario criador = funcionarios.findById(acesso.atual().getId())
                .orElseThrow(() -> new NotFoundException("Usuário não encontrado."));
        String sha256 = sha256(conteudo);
        if (notas.existsBySha256(sha256)) {
            throw new Conflict(notas.existsByGastoIdAndSha256(gastoId, sha256)
                    ? "Este arquivo já está anexado a este gasto."
                    : "Esta nota fiscal já está anexada a outro gasto. Cada nota pertence a um único gasto.");
        }
        if (cnpjNormalizado != null && numeroNormalizado != null
                && notas.existsByCnpjEmitenteAndNumero(cnpjNormalizado, numeroNormalizado)) {
            throw new Conflict("Já existe uma nota com este número para este CNPJ. Cada nota pertence a um único gasto.");
        }
        return new Dados(gasto, criador, numeroNormalizado, cnpjNormalizado, valor, dataEmissao, sha256);
    }

    private NotaFiscalResponse salvar(Dados dados, String chave, String nomeArquivo, TipoArquivo tipo, byte[] conteudo) {
        NotaFiscal nota = new NotaFiscal();
        nota.setGasto(dados.gasto());
        nota.setNumero(dados.numero());
        nota.setCnpjEmitente(dados.cnpj());
        nota.setValor(dados.valor());
        nota.setDataEmissao(dados.dataEmissao());
        nota.setArquivoChave(chave);
        nota.setArquivoNome(nomeArquivo);
        nota.setContentType(tipo.getContentType());
        nota.setTamanhoBytes(conteudo.length);
        nota.setSha256(dados.sha256());
        nota.setCriadoPor(dados.criador());
        try {
            return NotaFiscalResponse.from(notas.saveAndFlush(nota));
        } catch (DataIntegrityViolationException ex) {
            // Outra pessoa anexou a mesma nota ao mesmo tempo; o arquivo novo é descartado no rollback.
            throw new Conflict("Esta nota fiscal já está anexada a um gasto.");
        }
    }

    private Gasto gasto(Long id) {
        return gastos.findById(id).orElseThrow(() -> new NotFoundException("Gasto não encontrado."));
    }

    private static TipoArquivo tipoDe(byte[] conteudo) {
        return TipoArquivo.detectar(conteudo)
                .filter(TipoArquivo.NOTAS_FISCAIS::contains)
                .orElseThrow(() -> new BadRequest(
                        "Formato não suportado. Envie um arquivo " + TipoArquivo.descrever(TipoArquivo.NOTAS_FISCAIS) + "."));
    }

    private static String trim(String value) { return value == null || value.isBlank() ? null : value.trim(); }

    private static String nomeSeguro(String nome) {
        if (nome == null || nome.isBlank()) return "nota-fiscal";
        String normalizado = nome.replace('\\', '/');
        String base = normalizado.substring(normalizado.lastIndexOf('/') + 1);
        return base.length() > 255 ? base.substring(0, 255) : base;
    }

    private static String normalizarCnpj(String value) {
        if (value == null || value.isBlank()) return null;
        return value.replaceAll("\\D", "");
    }

    private static boolean cnpjValido(String cnpj) {
        if (cnpj.length() != 14 || cnpj.chars().distinct().count() == 1) return false;
        int[] pesos1 = {5,4,3,2,9,8,7,6,5,4,3,2};
        int[] pesos2 = {6,5,4,3,2,9,8,7,6,5,4,3,2};
        return digito(cnpj, pesos1) == cnpj.charAt(12) - '0'
                && digito(cnpj, pesos2) == cnpj.charAt(13) - '0';
    }

    private static int digito(String cnpj, int[] pesos) {
        int soma = 0;
        for (int i = 0; i < pesos.length; i++) soma += (cnpj.charAt(i) - '0') * pesos[i];
        int resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    }

    private static String sha256(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException ex) { throw new IllegalStateException("SHA-256 indisponível.", ex); }
    }
}
