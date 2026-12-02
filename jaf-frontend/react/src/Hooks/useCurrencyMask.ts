import { useState, useCallback } from "react";

const MAX_DIGITS = 15; // Limita a 15 dígitos (até trilhões)

export function useCurrencyMask(initialValue: string = "") {
  const [value, setValue] = useState(initialValue);

  const formatCurrency = useCallback((rawValue: string): string => {
    // Remove tudo que não é dígito
    let digits = rawValue.replace(/\D/g, "");

    // Limita o número de dígitos
    if (digits.length > MAX_DIGITS) {
      digits = digits.slice(0, MAX_DIGITS);
    }

    // Se vazio, retorna vazio
    if (digits === "") return "";

    // Converte para número em centavos
    const numberValue = Number(digits) / 100;

    // Formata como moeda brasileira
    return numberValue.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }, []);

  const setValueWithFormat = useCallback((newValue: string) => {
    const formatted = formatCurrency(newValue);
    setValue(formatted);
  }, [formatCurrency]);

  // Retorna o valor formatado para envio ao backend (remove formatação)
  const getNumericValue = useCallback((): number | null => {
    if (!value) return null;
    const digits = value.replace(/\D/g, "");
    if (digits === "") return null;
    return Number(digits) / 100;
  }, [value]);

  return {
    value,
    setValue: setValueWithFormat,
    getNumericValue,
  };
}
