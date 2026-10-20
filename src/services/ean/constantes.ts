// O projeto não valida o dígito verificador do EAN: trata "EAN" como uma
// sequência de 8 a 14 dígitos. Validar o dígito é decisão de produto.
export const PADRAO_DE_EAN = /^\d{8,14}$/;

export const PADRAO_DE_EAN_NO_INICIO = /^\d{8,14}\s+/;

export const PADRAO_SOMENTE_DIGITOS = /\D/g;
