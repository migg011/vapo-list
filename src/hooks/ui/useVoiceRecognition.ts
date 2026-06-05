import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionResultList {
  length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
  isFinal: boolean;
}

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message: string;
}

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: new () => SpeechRecognition;
  webkitSpeechRecognition?: new () => SpeechRecognition;
}

/**
 * Estrutura de resultado de parsing de voz
 * Contém ação, item, quantidade e nível de confiança
 */
export interface ParsedVoiceCommand {
  action: "add" | "remove" | "toggle_bought" | "toggle_skip";
  itemName: string;
  quantity?: number;
  confidence: number; // 0-100
  rawText: string;
  friendlyMessage: string;
}

/**
 * Mapa de palavras-chave de ação em português
 * Cada ação tem variações de termos para flexibilidade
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
    "coloca",
    "por favor",
    "pôr",
  ],
  remove: [
    "remover",
    "deletar",
    "tirar",
    "remove",
    "delete",
    "limpar",
    "tira",
    "tira aí",
    "cancela",
  ],
  toggle_bought: [
    "comprado",
    "comprei",
    "foi comprado",
    "já comprei",
    "bought",
    "marcado",
    "marca como comprado",
    "marcar",
    "marca",
  ],
  toggle_skip: [
    "pular",
    "skip",
    "não vou comprar",
    "cancela",
    "pula",
    "desmarcar",
    "desmarca",
    "não quero mais",
  ],
} as const;

/**
 * Mapa de números em português para dígitos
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
 * Normaliza texto removendo acentos, convertendo para minúscula
 * e limpando espaços extras
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/g, "")
    .trim();
}

/**
 * Detecta a intenção/ação do comando analisando palavras-chave
 * Retorna melhor match com score de confiança
 */
function detectAction(
  normalizedText: string
): { action: keyof typeof ACTION_KEYWORDS; confidence: number } {
  const words = normalizedText.split(/\s+/).filter(Boolean);

  let bestMatch: { action: keyof typeof ACTION_KEYWORDS; confidence: number; matchCount: number } = {
    action: "add",
    confidence: 0,
    matchCount: 0,
  };

  for (const [action, keywords] of Object.entries(ACTION_KEYWORDS)) {
    for (const keyword of keywords) {
      // Match exato de palavra completa
      if (words.includes(keyword)) {
        const newConfidence = 85;
        if (
          newConfidence > bestMatch.confidence ||
          (newConfidence === bestMatch.confidence && keyword.length > 4)
        ) {
          bestMatch = {
            action: action as keyof typeof ACTION_KEYWORDS,
            confidence: newConfidence,
            matchCount: 1,
          };
        }
      }

      // Substring match (menos confiável)
      if (
        normalizedText.includes(keyword) &&
        !words.includes(keyword) &&
        bestMatch.confidence < 60
      ) {
        bestMatch = {
          action: action as keyof typeof ACTION_KEYWORDS,
          confidence: 60,
          matchCount: 1,
        };
      }
    }
  }

  // Se nenhuma ação foi detectada, padrão é adicionar
  if (bestMatch.confidence === 0) {
    bestMatch = {
      action: "add",
      confidence: 30, // Confiança baixa para default
      matchCount: 0,
    };
  }

  return {
    action: bestMatch.action,
    confidence: bestMatch.confidence,
  };
}

/**
 * Extrai quantidade do texto
 * Tenta: números dígitos → palavras em português
 * Ex: "dois pacotes de arroz" → 2, "3 unidades de pão" → 3
 */
function extractQuantity(normalizedText: string): number | undefined {
  // Tenta encontrar dígitos seguidos de unidades
  const digitMatch = normalizedText.match(
    /(\d+)\s*(un|unidade|pacote|caixa|garrafa|kg|g|l|ml)?/i
  );
  if (digitMatch) {
    const num = parseInt(digitMatch[1], 10);
    if (num > 0 && num <= 999) return num;
  }

  // Tenta encontrar números em português
  const words = normalizedText.split(/\s+/).filter(Boolean);
  for (const word of words) {
    if (word in NUMERO_MAP) {
      const num = NUMERO_MAP[word];
      if (num > 0 && num <= 999) return num;
    }
  }

  return undefined;
}

/**
 * Extrai nome do item removendo:
 * - Verbos de ação
 * - Quantidades e unidades
 * - Preposições comuns
 * - Espaços desnecessários
 */
function extractItemName(
  normalizedText: string,
  detectedAction: keyof typeof ACTION_KEYWORDS
): string {
  let text = normalizedText;

  // Remove verbos de ação
  const actionKeywords = ACTION_KEYWORDS[detectedAction] || [];
  for (const keyword of actionKeywords) {
    text = text.replace(new RegExp(`\\b${keyword}\\b`, "gi"), " ");
  }

  // Remove números em português e dígitos
  for (const numWord of Object.keys(NUMERO_MAP)) {
    text = text.replace(new RegExp(`\\b${numWord}\\b`, "gi"), " ");
  }
  text = text.replace(/\b(\d+)\s*(un|unidade|pacote|caixa|garrafa|kg|g|l|ml)?\b/gi, " ");

  // Remove preposições e partículas comuns
  text = text.replace(/\b(de|do|da|dos|das|e|ou|a|o|um|uma)\b/gi, " ");
  text = text.replace(/\b(por favor|pf)\b/gi, " ");

  // Limpa espaços múltiplos e capitaliza
  text = text
    .trim()
    .replace(/\s+/g, " ")
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

  return text;
}

/**
 * Calcula score de confiança baseado em heurísticas
 * Considera: comprimento, presença de quantidade, clareza da ação
 */
function calculateConfidence(
  rawText: string,
  parsedName: string,
  actionConfidence: number,
  hasQuantity: boolean
): number {
  let confidence = actionConfidence;

  // Bônus se nome tem 3+ caracteres
  if (parsedName.length >= 3) confidence = Math.min(100, confidence + 10);
  if (parsedName.length >= 5) confidence = Math.min(100, confidence + 5);

  // Bônus se nome tem múltiplas palavras
  if (parsedName.split(/\s+/).length > 1) {
    confidence = Math.min(100, confidence + 8);
  }

  // Bônus se tem quantidade explícita
  if (hasQuantity) confidence = Math.min(100, confidence + 5);

  // Penalidade se nome muito curto
  if (parsedName.length < 2) confidence = Math.max(0, confidence - 30);

  // Penalidade se texto muito longo (possível ruído)
  if (rawText.length > 120) confidence = Math.max(0, confidence - 15);

  return Math.max(0, Math.min(100, confidence));
}

/**
 * Gera mensagem amigável em português para o usuário
 */
function generateFriendlyMessage(
  action: keyof typeof ACTION_KEYWORDS,
  itemName: string,
  quantity?: number
): string {
  const quantityStr = quantity ? ` (${quantity}x)` : "";

  const messages: Record<keyof typeof ACTION_KEYWORDS, string> = {
    add: `Adicionando "${itemName}"${quantityStr} à lista`,
    remove: `Removendo "${itemName}" da lista`,
    toggle_bought: `Marcando "${itemName}" como comprado`,
    toggle_skip: `Desmarcando "${itemName}" da lista`,
  };

  return messages[action] || "Executando comando";
}

/**
 * Algoritmo principal de parsing de comando de voz
 * 
 * Passos:
 * 1. Normaliza texto
 * 2. Detecta intenção/ação
 * 3. Extrai quantidade
 * 4. Extrai nome do item
 * 5. Valida resultado
 * 6. Calcula confiança
 * 7. Gera mensagem amigável
 */
export function parseVoiceCommand(rawText: string): ParsedVoiceCommand | null {
  if (!rawText || typeof rawText !== "string") {
    return null;
  }

  const normalized = normalize(rawText);
  if (normalized.length < 2) {
    return null;
  }

  // Step 1: Detecta ação
  const { action, confidence: actionConfidence } = detectAction(normalized);

  // Step 2: Extrai quantidade
  const quantity = extractQuantity(normalized);

  // Step 3: Extrai nome
  const itemName = extractItemName(normalized, action);

  // Step 4: Valida nome
  if (!itemName || itemName.length < 2) {
    return null;
  }

  // Step 5: Calcula confiança
  const confidence = calculateConfidence(
    rawText,
    itemName,
    actionConfidence,
    !!quantity
  );

  // Step 6: Gera mensagem
  const friendlyMessage = generateFriendlyMessage(action, itemName, quantity);

  return {
    action,
    itemName,
    quantity,
    confidence,
    rawText,
    friendlyMessage,
  };
}

/**
 * Hook para usar Web Speech API do navegador
 * Gerencia lifecycle, estados e erros
 */
export function useVoiceRecognition() {
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(true);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Inicializa Web Speech API na montagem do hook
  useEffect(() => {
    if (typeof window === "undefined") {
      setIsSupported(false);
      return;
    }

    const SpeechRecognitionAPI =
      (window as unknown as WindowWithSpeechRecognition).SpeechRecognition ||
      (window as unknown as WindowWithSpeechRecognition).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      setIsSupported(false);
      console.warn("Web Speech API not supported in this browser");
      return;
    }

    try {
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
          const transcriptSegment = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            setTranscript((prev) => {
              const combined = prev ? `${prev} ${transcriptSegment}` : transcriptSegment;
              return combined.trim();
            });
          } else {
            interim += transcriptSegment;
          }
        }

        if (interim) {
          setTranscript((prev) => {
            const combined = prev ? `${prev} ${interim}` : interim;
            return combined.trim();
          });
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        let errorMsg = "Erro no reconhecimento de voz";
        
        switch (event.error) {
          case "network_error":
            errorMsg = "Erro de rede. Verifique sua conexão.";
            break;
          case "no-speech":
            errorMsg = "Nenhum som detectado. Fale novamente.";
            break;
          case "audio-capture":
            errorMsg = "Microfone não disponível. Verifique permissões.";
            break;
          case "not-allowed":
            errorMsg = "Permissão de microfone negada pelo navegador.";
            break;
          default:
            errorMsg = `Erro: ${event.error}`;
        }
        
        setError(errorMsg);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    } catch (err) {
      console.error("Failed to initialize speech recognition:", err);
      setIsSupported(false);
    }

    // Cleanup: para reconhecimento ao desmontar
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignorar erros de abort
        }
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const startListening = useCallback(() => {
    if (!isSupported || !recognitionRef.current) {
      setError("Web Speech API não suportado neste navegador");
      return;
    }

    // Se já está ouvindo, não inicia novamente
    if (isListening) {
      return;
    }

    try {
      abortControllerRef.current = new AbortController();
      recognitionRef.current.start();
    } catch (err) {
      console.error("Error starting speech recognition:", err);
      setError("Erro ao iniciar reconhecimento de voz");
    }
  }, [isSupported, isListening]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current && isListening) {
      try {
        recognitionRef.current.stop();
      } catch (err) {
        console.error("Error stopping speech recognition:", err);
      }
    }
  }, [isListening]);

  const abortListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch (err) {
        console.error("Error aborting speech recognition:", err);
      }
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setIsListening(false);
    setTranscript("");
    setError(null);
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
    abortListening,
    resetTranscript,
  };
}

/**
 * Hook composto: Reconhecimento de Voz + Parsing de Comando
 * 
 * Gerencia automaticamente:
 * - Gravação de áudio
 * - Parsing de comando
 * - Estados de confiança
 * - Execução de ações
 * 
 * Uso:
 * ```tsx
 * const voice = useVoiceCommand();
 * voice.startListening();
 * if (voice.lastCommand?.confidence >= 70) {
 *   voice.executeCommand(list.addItem);
 * }
 * ```
 */
export function useVoiceCommand() {
  const voice = useVoiceRecognition();
  const [lastCommand, setLastCommand] = useState<ParsedVoiceCommand | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Auto-parse ao finalizar gravação
  useEffect(() => {
    if (voice.transcript && !voice.isListening) {
      const parsed = parseVoiceCommand(voice.transcript);
      if (parsed) {
        setLastCommand(parsed);
      }
    }
  }, [voice.transcript, voice.isListening]);

  const executeCommand = useCallback(
    async (
      callback: (command: ParsedVoiceCommand) => Promise<void> | void
    ): Promise<boolean> => {
      if (!lastCommand) return false;

      // Só executa com confiança >= 60%
      if (lastCommand.confidence < 60) {
        return false;
      }

      setIsProcessing(true);
      try {
        await Promise.resolve(callback(lastCommand));
        voice.resetTranscript();
        setLastCommand(null);
        return true;
      } catch (err) {
        console.error("Error executing voice command:", err);
        return false;
      } finally {
        setIsProcessing(false);
      }
    },
    [lastCommand, voice]
  );

  const clearLastCommand = useCallback(() => {
    setLastCommand(null);
  }, []);

  return {
    ...voice,
    lastCommand,
    executeCommand,
    clearLastCommand,
    isProcessing,
    isParseable: lastCommand !== null && lastCommand.confidence >= 60,
    hasLowConfidence: lastCommand !== null && lastCommand.confidence < 60,
  };
}
