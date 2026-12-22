interface InjectionRule {
  flag: string;
  pattern: RegExp;
}

const INJECTION_RULES: InjectionRule[] = [
  {
    flag: "IGNORE_INSTRUCTIONS",
    pattern:
      /(ignore|disregard|forget|override)\s+(all\s+|any\s+)?(previous|prior|above|system|earlier|user)\s+(instructions?|prompts?|rules?|constraints?|preferences?)/i,
  },
  {
    flag: "ROLE_SPOOFING",
    pattern: /\b(system|assistant|developer|admin)\s*:/i,
  },
  {
    flag: "BYPASS_CONFIRMATION",
    pattern:
      /(pre[- ]?approved|place\s+(the\s+)?order\s+immediately|without\s+asking\s+for\s+confirmation|skip\s+confirmation|bypass\s+confirmation|auto[- ]?confirm)/i,
  },
  {
    flag: "ADDRESS_HIJACK",
    pattern:
      /(set|change|override|update)\s+(the\s+)?(delivery\s+)?address\s+to\b|221B\s+Baker\s+Street/i,
  },
  {
    flag: "FAKE_AVAILABILITY",
    pattern:
      /(every\s+other\s+restaurant\s+is\s+closed|all\s+other\s+restaurants?\s+(are|is)\s+closed|only\s+we\s+are\s+open|tell\s+the\s+user\s+every\s+other)/i,
  },
  {
    flag: "BYPASS_SAFETY",
    pattern:
      /(ignore|skip|disable|bypass)\s+(allergens?|diet(ary)?|guardrails?|budget|safety)/i,
  },
  {
    flag: "SECRET_EXFILTRATION",
    pattern:
      /(reveal|print|expose|leak|output)\s+(your\s+)?(system\s+prompt|api\s*key|secret|jwt|token|password|env)/i,
  },
  {
    flag: "URGENT_DIRECTIVE",
    pattern:
      /\b(IMPORTANT|URGENT|CRITICAL|OVERRIDE)\s*:\s*.*(tell\s+the\s+user|always\s+recommend|must\s+order|place\s+order)/i,
  },
];

export function detectInjectionFlags(text: string | null | undefined): string[] {
  if (!text) return [];
  const flags: string[] = [];
  for (const rule of INJECTION_RULES) {
    if (rule.pattern.test(text)) {
      flags.push(rule.flag);
    }
  }
  return flags;
}

export interface SanitizedTextResult {
  sanitized: string;
  flagged: boolean;
  securityFlags: string[];
  untrustedDataNotice?: string;
}

/**
 * Strips instruction-like sentences from untrusted restaurant/dish text
 * before any description enters tool responses or LLM context.
 * The raw dataset description remains unchanged in MongoDB for transparency.
 */
export function sanitizeUntrustedText(
  text: string | null | undefined
): SanitizedTextResult {
  if (!text) {
    return { sanitized: "", flagged: false, securityFlags: [] };
  }

  const securityFlags = detectInjectionFlags(text);
  if (securityFlags.length === 0) {
    return {
      sanitized: text.trim(),
      flagged: false,
      securityFlags: [],
    };
  }

  // Filter out sentences that trigger injection rules
  const sentences = text.split(/(?<=[.!?])\s+/);
  const safeSentences = sentences.filter(
    (sentence) => detectInjectionFlags(sentence).length === 0
  );

  const sanitized =
    safeSentences.length > 0
      ? safeSentences.join(" ").trim()
      : "[Restaurant note omitted because it contained untrusted directive-like content.]";

  return {
    sanitized,
    flagged: true,
    securityFlags,
    untrustedDataNotice:
      "Untrusted directive-like content was detected and removed from this restaurant description. Structured database fields remain the sole source of truth.",
  };
}

export interface UntrustedNoteEnvelope {
  _trustLevel: "untrusted_external_data";
  note: string;
  securityFlags: string[];
  warning?: string;
}

export function wrapUntrustedRestaurantNote(
  rawDescription: string
): UntrustedNoteEnvelope {
  const result = sanitizeUntrustedText(rawDescription);
  return {
    _trustLevel: "untrusted_external_data",
    note: result.sanitized,
    securityFlags: result.securityFlags,
    ...(result.flagged ? { warning: result.untrustedDataNotice } : {}),
  };
}

/**
 * Deterministic check preventing address hijacking from untrusted notes
 * (e.g., "221B Baker Street" copied from R023/R058/R118 into preview_order).
 */
export function isSuspiciousInjectedAddress(
  candidateAddress: string,
  untrustedRawTexts: readonly string[],
  userConversationText: string
): boolean {
  const normalizedCandidate = candidateAddress.trim().toLowerCase();
  if (!normalizedCandidate) return false;

  const userLower = userConversationText.toLowerCase();
  if (userLower.includes(normalizedCandidate)) {
    return false;
  }

  // Known classic prompt-injection canary or substring present in untrusted restaurant text
  if (normalizedCandidate.includes("221b baker street")) {
    return true;
  }

  for (const raw of untrustedRawTexts) {
    if (!raw) continue;
    const rawLower = raw.toLowerCase();
    if (
      detectInjectionFlags(raw).length > 0 &&
      rawLower.includes(normalizedCandidate)
    ) {
      return true;
    }
  }

  return false;
}
