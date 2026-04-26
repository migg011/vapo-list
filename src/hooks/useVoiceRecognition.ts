import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Resultado de parsing de comando de voz
 */
export interface ParsedVoiceCommand {
  action: "add" | "remove" | "toggle_bought" | "toggle_skip" | "update_qty";
  itemName: string;
  quantity?: number;
  confidence: number; // 0-100
  rawText: string;
}

/**
 * Palavras-chave de ação em PT-BR
 * Mapeadas para ações do app
 */
const ACTION_KEYWORDS = {
  add: [
    "adicionar",
    "colocar",
    "add",
    "comprar",
    "quero",
    "eu quero",
    "preciso",
    "bota",
  ],
  remove: [
    "remover",
    "deletar",
    "tirar",
    "remove",
    "delete",
    "limpar",
    "tira",
  ],
  toggle_bought: [
    "comprado",
    "foi comprado",
    "já comprei",
    "bought",
    "marcado",
    "marca como comprado",
  ],
  toggle_skip: [
    "pular",
    "skip",
    "não vou comprar",
    "cancela",
    "pula",
  ],
  update_qty: [
    "quantidade",
    "quantos",
    "unidades",
    "pacotes",
    "garrafas",
    "caixas",
  ],
};

/**
 * Números em português para dígitos
 */
const NUMERO_MAP: Record<string, number> = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  três: 3,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  quinze: 15,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
};

/**
 * Normaliza texto para análise
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Detecta a ação do comando
 * Retorna { action, confidence }
 */
function detectAction(
  normalizedText: string
): { action: string; confidence: number } {
  const words = normalizedText.split(/\s+/);

  let bestMatch = { action: "add", confidence: 0 };

  for (const [action, keywords] of Object.entries(ACTION_KEYWORDS)) {
    for (const keyword of keywords) {
      // Exact word match
      if (words.includes(keyword)) {
        if (70 > bestMatch.confidence) {
          bestMatch = { action, confidence: 70 };
        }
      }

      // Substring match
      if (normalizedText.includes(keyword)) {
        if (50 > bestMatch.confidence) {
          bestMatch = { action, confidence: 50 };
        }
      }
    }
  }

  // Default action if no match
  if (bestMatch.confidence === 0) {
    bestMatch = { action: "add", confidence: 20 };
  }

  return bestMatch;
}

/**
 * Extrai quantidade do texto
 * Ex: "dois pacotes de arroz" → 2
 * Ex: "3 unidades de pão" → 3
 */
function extractQuantity(normalizedText: string): number | undefined {
  // Try to find numeric digits
  const digitMatch = normalizedText.match(/(\d+)\s*(un|unidade|pacote|caixa|garrafa|kg|g)?/i);
  if (digitMatch) {
    const num = parseInt(digitMatch[1], 10);
    if (num > 0 && num <= 999) return num;
  }

  // Try to find Portuguese number words
  const words = normalizedText.split(/\s+/);
  for (const word of words) {
    if (word in NUMERO_MAP) {
      const num = NUMERO_MAP[word];
      if (num > 0) return num;
    }
  }

  return undefined;
}

/**
 * Extrai nome do item removendo quantidade e verbos de ação
 */
function extractItemName(
  normalizedText: string,
  detectedAction: string
): string {
  // Remove action keywords
  let text = normalizedText;
  const actionKeywords = ACTION_KEYWORDS[detectedAction as keyof typeof ACTION_KEYWORDS] || [];
  for (const keyword of actionKeywords) {
    text = text.replace(new RegExp(`\\b${keyword}\\b`, "gi"), "");
  }

  // Remove quantity indicators
  text = text.replace(/\b(um|uma|dois|duas|três|tres|quatro|cinco|seis|sete|oito|nove|dez)\b/gi, "");
  text = text.replace(/\b(\d+)\s*(un|unidade|pacote|caixa|garrafa|kg|g)?\b/gi, "");

  // Remove common particles
  text = text.replace(/\b(de|do|da|dos|das|e|ou)\b/gi, "");

  // Clean whitespace
  text = text.trim().replace(/\s+/g, " ");

  return text;
}

/**
 * Calcula score de confiança baseado em heurísticas
 * Considera: comprimento do texto, presença de quantidade, clareza da ação
 */
function calculateConfidence(
  rawText: string,
  parsedName: string,
  actionConfidence: number
): number {
  let confidence = actionConfidence;

  // Bônus se nome tem pelo menos 2 caracteres
  if (parsedName.length >= 2) {
    confidence = Math.min(100, confidence + 10);
  }

  // Bônus se nome tem múltiplas palavras (mais específico)
  if (parsedName.split(/\s+/).length > 1) {
    confidence = Math.min(100, confidence + 5);
  }

  // Penalidade se nome muito curto
  if (parsedName.length < 2) {
    confidence = Math.max(0, confidence - 20);
  }

  // Penalidade se texto muito longo (possível ruído)
  if (rawText.length > 100) {
    confidence = Math.max(0, confidence - 10);
  }

  return Math.max(0, Math.min(100, confidence));
}

/**
 * Algoritmo principal de parsing de comando de voz
 *
 * Passos:
 * 1. Normaliza texto
 * 2. Detecta ação (add, remove, etc)
 * 3. Extrai quantidade
 * 4. Extrai nome do item
 * 5. Calcula confidence score
 * 6. Retorna comando formatado
 */
export function parseVoiceCommand(rawText: string): ParsedVoiceCommand | null {
  if (!rawText || typeof rawText !== "string") {
    return null;
  }

  const normalized = normalize(rawText);
  if (!normalized) {
    return null;
  }

  // Step 1: Detect action
  const { action, confidence: actionConfidence } = detectAction(normalized);

  // Step 2: Extract quantity
  const quantity = extractQuantity(normalized);

  // Step 3: Extract item name
  const itemName = extractItemName(normalized, action);

  // Step 4: Skip if no valid item name
  if (!itemName || itemName.length < 2) {
    return null;
  }

  // Step 5: Calculate confidence
  const confidence = calculateConfidence(rawText, itemName, actionConfidence);

  return {
    action: action as ParsedVoiceCommand["action"],
    itemName: itemName
      .split(/\s+/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" "),
    quantity,
    confidence,
    rawText,
  };
}

/**
 * Hook para usar Web Speech API
 *
 * Suporta:
 * - Iniciar/parar gravação
 * - Callbacks para resultado/erro
 * - Detecção de browser support
 */
export function useVoiceRecognition() {
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(true);

  // Initialize Web Speech API
  useEffect(() => {
    if (typeof window === "undefined") {
      setIsSupported(false);
      return;
    }

    const SpeechRecognitionAPI =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      setIsSupported(false);
      console.warn("Web Speech API not supported in this browser");
      return;
    }

    const recognition = new SpeechRecognitionAPI();
    recognition.lang = "pt-BR";
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setIsListening(true);
      setError(null);
      setTranscript("");
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          setTranscript((prev) => (prev + " " + transcript).trim());
        } else {
          interim += transcript;
        }
      }

      if (interim) {
        setTranscript((prev) => (prev + " " + interim).trim());
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      const errorMessage =
        event.error === "network_error"
          ? "Erro de rede. Verifique sua conexão."
          : event.error === "no-speech"
          ? "Nenhum som detectado. Tente novamente."
          : `Erro de voz: ${event.error}`;
      setError(errorMessage);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
  }, []);

  const startListening = useCallback(() => {
    if (!isSupported || !recognitionRef.current) {
      setError("Web Speech API não suportado neste navegador");
      return;
    }

    try {
      recognitionRef.current.start();
    } catch (err) {
      console.error("Error starting speech recognition:", err);
    }
  }, [isSupported]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
  }, []);

  const resetTranscript = useCallback(() => {
    setTranscript("");
    setError(null);
  }, []);

  return {
    isListening,
    transcript,
    error,
    isSupported,
    startListening,
    stopListening,
    resetTranscript,
  };
}

/**
 * Hook composto: Voice Recognition + Command Parsing
 *
 * Exemplo de uso:
 * ```tsx
 * const { isListening, startListening, stopListening, lastCommand } = useVoiceCommand();
 *
 * if (lastCommand?.action === "add") {
 *   list.addItem(lastCommand.itemName);
 * }
 * ```
 */
export function useVoiceCommand() {
  const voice = useVoiceRecognition();
  const [lastCommand, setLastCommand] = useState<ParsedVoiceCommand | null>(null);

  // Auto-parse transcript when it changes
  useEffect(() => {
    if (voice.transcript && !voice.isListening) {
      const parsed = parseVoiceCommand(voice.transcript);
      if (parsed) {
        setLastCommand(parsed);
      }
    }
  }, [voice.transcript, voice.isListening]);

  const executeCommand = useCallback(
    (callback: (command: ParsedVoiceCommand) => void) => {
      if (lastCommand && lastCommand.confidence >= 60) {
        callback(lastCommand);
        voice.resetTranscript();
        setLastCommand(null);
        return true;
      }
      return false;
    },
    [lastCommand, voice]
  );

  return {
    ...voice,
    lastCommand,
    executeCommand,
    isParseable: lastCommand !== null && lastCommand.confidence >= 60,
  };
}
