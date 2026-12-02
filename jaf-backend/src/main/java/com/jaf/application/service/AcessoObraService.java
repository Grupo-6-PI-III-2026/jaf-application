package com.jaf.application.service;

import com.jaf.application.enums.Cargo;
import com.jaf.application.enums.Permissao;
import com.jaf.application.exceptions.Forbidden;
import com.jaf.application.model.Funcionario;
import com.jaf.application.repository.AlocacaoObraRepository;
import com.jaf.application.repository.FuncionarioRepository;
import org.springframework.security.core.context.SecurityContextHolder;
import com.jaf.application.dto.FuncionarioDetalhesDto;
import org.springframework.stereotype.Service;

@Service
public class AcessoObraService {
    private static final String MENSAGEM_ADMIN_CARGO_FIXO = "O cargo de um administrador não pode ser alterado.";

    private final FuncionarioRepository funcionarios;
    private final AlocacaoObraRepository alocacoes;

    public AcessoObraService(FuncionarioRepository funcionarios, AlocacaoObraRepository alocacoes) {
        this.funcionarios = funcionarios;
        this.alocacoes = alocacoes;
    }

    public Funcionario atual() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) throw new Forbidden("Autenticação obrigatória.");
        if (auth.getPrincipal() instanceof FuncionarioDetalhesDto detalhes) {
            return funcionarios.findById(detalhes.getId())
                    .orElseThrow(() -> new Forbidden("Usuário autenticado não encontrado."));
        }
        return funcionarios.findByEmailIgnoreCase(auth.getName())
                .orElseThrow(() -> new Forbidden("Usuário autenticado não encontrado."));
    }

    public boolean isAdmin() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) return false;
        if (auth.getPrincipal() instanceof FuncionarioDetalhesDto detalhes) {
            return detalhes.getAuthorities().stream().anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()));
        }
        return funcionarios.findByEmailIgnoreCase(auth.getName())
                .map(f -> f.getCargoGlobal() == Cargo.ADMIN).orElse(false);
    }

    /** Para regras que dependem do registro alvo (criar exige uma permissão, alterar exige outra). */
    public boolean possuiPermissao(Permissao permissao) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.isAuthenticated() && auth.getAuthorities().stream()
                .anyMatch(autoridade -> permissao.name().equals(autoridade.getAuthority()));
    }

    public void exigirAdmin() {
        if (!isAdmin()) throw new Forbidden("Operação restrita a ADMIN.");
    }

    public void exigirCriacaoFuncionario(Cargo cargo) {
        if (cargo == Cargo.ADMIN) exigirAdmin();
    }

    public void exigirEdicaoFuncionario(Funcionario funcionario, Cargo novoCargo) {
        boolean alteraCargo = funcionario.getCargoGlobal() != novoCargo;
        if (funcionario.getCargoGlobal() == Cargo.ADMIN || alteraCargo) {
            exigirAdmin();
        }
        if (alteraCargo) {
            exigirGestaoDeAcessoDeOutro(funcionario);
            exigirAlteracaoDeCargo(funcionario);
        }
    }

    public void exigirAlteracaoDeCargo(Funcionario alvo) {
        if (alvo.getCargoGlobal() == Cargo.ADMIN) throw new Forbidden(MENSAGEM_ADMIN_CARGO_FIXO);
    }

    public void exigirInativacaoDeOutro(Funcionario alvo) {
        exigirOutroFuncionario(alvo, "Não é permitido inativar ou reativar a própria conta.");
    }

    public void exigirExclusaoFuncionario(Funcionario funcionario) {
        if (funcionario.getCargoGlobal() == Cargo.ADMIN) exigirAdmin();
    }

    public void exigirGestaoDeAcessoDeOutro(Funcionario alvo) {
        exigirOutroFuncionario(alvo, "Não é permitido alterar o próprio cargo ou as próprias permissões.");
    }

    public void exigirExclusaoDeOutro(Funcionario alvo) {
        exigirOutroFuncionario(alvo, "Para excluir a própria conta, use a opção do seu perfil.");
    }

    private void exigirOutroFuncionario(Funcionario alvo, String mensagem) {
        if (atual().getId().equals(alvo.getId())) throw new Forbidden(mensagem);
    }

    public void exigirObra(Long obraId) {
        Funcionario usuario = atual();
        if (usuario.getCargoGlobal() != Cargo.ADMIN
                && !alocacoes.existsAtiva(usuario.getId(), obraId, java.time.LocalDate.now())) {
            throw new Forbidden("Usuário não possui acesso a esta obra.");
        }
    }

    public void exigirRegistroReembolso(Long obraId) {
        Cargo cargo = atual().getCargoGlobal();
        if (cargo != Cargo.ADMIN && cargo != Cargo.RESPONSAVEL_ADMINISTRATIVO) {
            throw new Forbidden("Somente ADMIN e RESPONSAVEL_ADMINISTRATIVO podem registrar reembolsos.");
        }
        exigirObra(obraId);
    }

    public boolean podeVerObra(Long obraId) {
        exigirObra(obraId);
        return true;
    }

    public boolean podeRegistrarReembolso(Long obraId) {
        exigirRegistroReembolso(obraId);
        return true;
    }
}