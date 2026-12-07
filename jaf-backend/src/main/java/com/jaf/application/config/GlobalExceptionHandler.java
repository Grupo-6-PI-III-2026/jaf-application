package com.jaf.application.config;

import com.jaf.application.exceptions.BadRequest;
import com.jaf.application.exceptions.Conflict;
import com.jaf.application.exceptions.Forbidden;
import com.jaf.application.exceptions.NoContent;
import com.jaf.application.exceptions.NotFoundException;
import com.jaf.application.exceptions.StaleVersion;
import com.jaf.application.exceptions.TooManyRequests;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger logger = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler({org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
            org.springframework.http.converter.HttpMessageNotReadableException.class,
            org.springframework.web.bind.MissingServletRequestParameterException.class,
            java.time.format.DateTimeParseException.class})
    public ResponseEntity<ErrorResponse> handleInvalidInput(Exception ex, WebRequest request) {
        return handleBadRequest(new BadRequest("Parâmetros, data ou corpo da requisição inválidos."), request);
    }

    @ExceptionHandler(BadRequest.class)
    public ResponseEntity<ErrorResponse> handleBadRequest(BadRequest ex, WebRequest request) {
        logger.warn("BadRequest: {} - Path: {}", ex.getMessage(), request.getDescription(false));
        ErrorResponse error = new ErrorResponse(
                LocalDateTime.now(),
                HttpStatus.BAD_REQUEST.value(),
                "Bad Request",
                ex.getMessage(),
                request.getDescription(false).replace("uri=", "")
        );
        return new ResponseEntity<>(error, HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler(TooManyRequests.class)
    public ResponseEntity<ErrorResponse> handleTooManyRequests(TooManyRequests ex, WebRequest request) {
        logger.warn("Login rate limit atingido - Path: {}", request.getDescription(false));
        ErrorResponse error = new ErrorResponse(LocalDateTime.now(), 429, "Too Many Requests",
                ex.getMessage(), request.getDescription(false).replace("uri=", ""));
        return ResponseEntity.status(429).header("Retry-After", "900").body(error);
    }

    @ExceptionHandler(NotFoundException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(NotFoundException ex, WebRequest request) {
        logger.warn("NotFoundException: {} - Path: {}", ex.getMessage(), request.getDescription(false));
        ErrorResponse error = new ErrorResponse(
                LocalDateTime.now(),
                HttpStatus.NOT_FOUND.value(),
                "Not Found",
                ex.getMessage(),
                request.getDescription(false).replace("uri=", "")
        );
        return new ResponseEntity<>(error, HttpStatus.NOT_FOUND);
    }

    @ExceptionHandler({StaleVersion.class, org.springframework.dao.OptimisticLockingFailureException.class})
    public ResponseEntity<ErrorResponseComCodigo> handleStaleVersion(Exception ex, WebRequest request) {
        logger.warn("Versão desatualizada - Path: {}", request.getDescription(false));
        ErrorResponseComCodigo error = new ErrorResponseComCodigo(
                LocalDateTime.now(),
                HttpStatus.CONFLICT.value(),
                "Conflict",
                StaleVersion.MENSAGEM,
                request.getDescription(false).replace("uri=", ""),
                StaleVersion.CODIGO
        );
        return new ResponseEntity<>(error, HttpStatus.CONFLICT);
    }

    @ExceptionHandler(Conflict.class)
    public ResponseEntity<ErrorResponse> handleConflict(Conflict ex, WebRequest request) {
        logger.warn("Conflict: {} - Path: {}", ex.getMessage(), request.getDescription(false));
        ErrorResponse error = new ErrorResponse(
                LocalDateTime.now(),
                HttpStatus.CONFLICT.value(),
                "Conflict",
                ex.getMessage(),
                request.getDescription(false).replace("uri=", "")
        );
        return new ResponseEntity<>(error, HttpStatus.CONFLICT);
    }

    /** Restrição única violada por gravações simultâneas (ex.: duas pessoas registrando a mesma presença). */
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> handleDataIntegrity(DataIntegrityViolationException ex, WebRequest request) {
        logger.warn("DataIntegrityViolation: {} - Path: {}", ex.getMostSpecificCause().getMessage(), request.getDescription(false));
        return handleConflict(new Conflict("Este registro foi alterado ao mesmo tempo por outra pessoa. Recarregue e tente novamente."), request);
    }

    @ExceptionHandler(Forbidden.class)
    public ResponseEntity<ErrorResponse> handleForbidden(Forbidden ex, WebRequest request) {
        logger.warn("Forbidden: {} - Path: {}", ex.getMessage(), request.getDescription(false));
        ErrorResponse error = new ErrorResponse(
                LocalDateTime.now(),
                HttpStatus.FORBIDDEN.value(),
                "Forbidden",
                ex.getMessage(),
                request.getDescription(false).replace("uri=", "")
        );
        return new ResponseEntity<>(error, HttpStatus.FORBIDDEN);
    }

    @ExceptionHandler(NoContent.class)
    public ResponseEntity<ErrorResponse> handleNoContent(NoContent ex, WebRequest request) {
        logger.info("NoContent: {} - Path: {}", ex.getMessage(), request.getDescription(false));
        ErrorResponse error = new ErrorResponse(
                LocalDateTime.now(),
                HttpStatus.NO_CONTENT.value(),
                "No Content",
                ex.getMessage(),
                request.getDescription(false).replace("uri=", "")
        );
        return new ResponseEntity<>(error, HttpStatus.NO_CONTENT);
    }

    @ExceptionHandler(BadCredentialsException.class)
    public ResponseEntity<ErrorResponse> handleBadCredentials(BadCredentialsException ex, WebRequest request) {
        logger.warn("BadCredentialsException: {} - Path: {}", ex.getMessage(), request.getDescription(false));
        ErrorResponse error = new ErrorResponse(
                LocalDateTime.now(),
                HttpStatus.UNAUTHORIZED.value(),
                "Unauthorized",
                "Credenciais inválidas",
                request.getDescription(false).replace("uri=", "")
        );
        return new ResponseEntity<>(error, HttpStatus.UNAUTHORIZED);
    }

    @ExceptionHandler(org.springframework.security.authentication.DisabledException.class)
    public ResponseEntity<ErrorResponse> handleDisabled(org.springframework.security.authentication.DisabledException ex, WebRequest request) {
        logger.warn("DisabledException: {} - Path: {}", ex.getMessage(), request.getDescription(false));
        ErrorResponse error = new ErrorResponse(
                LocalDateTime.now(),
                HttpStatus.UNAUTHORIZED.value(),
                "Unauthorized",
                "Usuário inativo. Entre em contato com o administrador.",
                request.getDescription(false).replace("uri=", "")
        );
        return new ResponseEntity<>(error, HttpStatus.UNAUTHORIZED);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ErrorResponse> handleAccessDenied(AccessDeniedException ex, WebRequest request) {
        logger.warn("AccessDeniedException: {} - Path: {}", ex.getMessage(), request.getDescription(false));
        ErrorResponse error = new ErrorResponse(
                LocalDateTime.now(),
                HttpStatus.FORBIDDEN.value(),
                "Access Denied",
                "Você não tem permissão para acessar este recurso",
                request.getDescription(false).replace("uri=", "")
        );
        return new ResponseEntity<>(error, HttpStatus.FORBIDDEN);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ErrorResponse> handleResponseStatus(ResponseStatusException ex, WebRequest request) {
        HttpStatus status = HttpStatus.valueOf(ex.getStatusCode().value());
        logger.warn("ResponseStatusException: {} - Path: {}", ex.getReason(), request.getDescription(false));
        ErrorResponse error = new ErrorResponse(
                LocalDateTime.now(),
                status.value(),
                status.getReasonPhrase(),
                ex.getReason(),
                request.getDescription(false).replace("uri=", "")
        );
        return new ResponseEntity<>(error, status);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ValidationError> handleValidationExceptions(MethodArgumentNotValidException ex, WebRequest request) {
        logger.warn("Validation error: {} - Path: {}", ex.getMessage(), request.getDescription(false));
        Map<String, String> errors = new LinkedHashMap<>();
        ex.getBindingResult().getAllErrors().forEach((error) -> {
            String fieldName = error instanceof FieldError fieldError ? fieldError.getField() : error.getObjectName();
            errors.putIfAbsent(fieldName, error.getDefaultMessage());
        });

        String mensagem = errors.isEmpty() ? "Erro de validação nos campos" : String.join(". ", errors.values());

        ValidationError validationError = new ValidationError(
                LocalDateTime.now(),
                HttpStatus.BAD_REQUEST.value(),
                "Validation Failed",
                mensagem,
                request.getDescription(false).replace("uri=", ""),
                errors
        );
        return new ResponseEntity<>(validationError, HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler(org.springframework.web.servlet.resource.NoResourceFoundException.class)
    public ResponseEntity<ErrorResponse> handleUnknownRoute(Exception ex, WebRequest request) {
        return handleNotFound(new NotFoundException("Recurso não encontrado."), request);
    }

    @ExceptionHandler(org.springframework.web.HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleMethodNotSupported(Exception ex, WebRequest request) {
        return erroDoCliente(HttpStatus.METHOD_NOT_ALLOWED, "Método não permitido para este recurso.", request);
    }

    @ExceptionHandler(org.springframework.web.HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleMediaTypeNotSupported(Exception ex, WebRequest request) {
        return erroDoCliente(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Formato de conteúdo não suportado.", request);
    }

    private ResponseEntity<ErrorResponse> erroDoCliente(HttpStatus status, String mensagem, WebRequest request) {
        logger.warn("{} - Path: {}", mensagem, request.getDescription(false));
        return new ResponseEntity<>(new ErrorResponse(LocalDateTime.now(), status.value(), status.getReasonPhrase(),
                mensagem, request.getDescription(false).replace("uri=", "")), status);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleGlobalException(Exception ex, WebRequest request) {
        logger.error("Unexpected error: {} - Path: {}", ex.getMessage(), request.getDescription(false), ex);
        ErrorResponse error = new ErrorResponse(
                LocalDateTime.now(),
                HttpStatus.INTERNAL_SERVER_ERROR.value(),
                "Internal Server Error",
                "Ocorreu um erro inesperado. Tente novamente mais tarde.",
                request.getDescription(false).replace("uri=", "")
        );
        return new ResponseEntity<>(error, HttpStatus.INTERNAL_SERVER_ERROR);
    }

    record ErrorResponse(
            LocalDateTime timestamp,
            int status,
            String error,
            String message,
            String path,
            String requestId
    ) {
        ErrorResponse(LocalDateTime timestamp, int status, String error, String message, String path) {
            this(timestamp, status, error, message, path, org.slf4j.MDC.get("requestId"));
        }
    }

    record ErrorResponseComCodigo(
            LocalDateTime timestamp,
            int status,
            String error,
            String message,
            String path,
            String code,
            String requestId
    ) {
        ErrorResponseComCodigo(LocalDateTime timestamp, int status, String error, String message, String path, String code) {
            this(timestamp, status, error, message, path, code, org.slf4j.MDC.get("requestId"));
        }
    }

    record ValidationError(
            LocalDateTime timestamp,
            int status,
            String error,
            String message,
            String path,
            Map<String, String> fields,
            String requestId
    ) {
        ValidationError(LocalDateTime timestamp, int status, String error, String message, String path, Map<String, String> fields) {
            this(timestamp, status, error, message, path, fields, org.slf4j.MDC.get("requestId"));
        }
    }
}