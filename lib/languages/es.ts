import type { LanguagePack } from "./types";

/**
 * Spanish (Mexican) for an English speaker.
 *
 * Same principle as the French pack: the trouble spots are the failures
 * English speakers reliably produce, not a generic list of hard things.
 * Latin American Spanish because it's what most learners in North America
 * will actually hear; the voice falls back to any Spanish voice if the
 * browser has no es-MX one.
 */

export const spanish: LanguagePack = {
  code: "es",
  name: "Spanish",
  bcp47: "es-MX",

  // FSI Category I, like French: ~600-750 hours to professional proficiency,
  // ~350-400 to conversational B1.
  fsiCategory: 1,
  hoursToConversational: [350, 400],

  troubleSpots: [
    {
      id: "r-vs-rr",
      label: "pero vs perro (tap vs trill)",
      description:
        "A single r between vowels is one quick tap of the tongue, close to the 'tt' in American " +
        "'butter'. rr (and r at the start of a word) is a rolled trill. Mixing them changes the word.",
      kind: "phoneme",
      fromLevel: "A0",
      examples: [
        { target: "pero", gloss: "but", confusedWith: "perro (dog)" },
        { target: "caro", gloss: "expensive", confusedWith: "carro (car)" },
        { target: "coro", gloss: "choir", confusedWith: "corro (I run)" },
        { target: "rojo", gloss: "red" },
      ],
    },
    {
      id: "pure-vowels",
      label: "Five pure vowels",
      description:
        "Spanish has five short, steady vowels. English speakers glide them ('no' becomes 'noh-oo') " +
        "and reduce unstressed ones to 'uh', which blurs words that differ by a single vowel.",
      kind: "phoneme",
      fromLevel: "A0",
      examples: [
        { target: "peso", gloss: "weight", confusedWith: "piso (floor)" },
        { target: "mesa", gloss: "table", confusedWith: "misa (mass)" },
        { target: "casa", gloss: "house", confusedWith: "cosa (thing)" },
        { target: "mucho", gloss: "a lot", confusedWith: "macho (male)" },
      ],
    },
    {
      id: "stress",
      label: "Stress and written accents",
      description:
        "Where the stress falls changes meaning and tense: 'hablo' is I speak, 'habló' is he spoke. " +
        "The written accent marks exactly where to put it, so read it as an instruction.",
      kind: "phoneme",
      fromLevel: "A1",
      examples: [
        { target: "papá", gloss: "dad", confusedWith: "papa (potato)" },
        { target: "está", gloss: "is", confusedWith: "esta (this)" },
        { target: "habló", gloss: "he spoke", confusedWith: "hablo (I speak)" },
        { target: "público", gloss: "public", confusedWith: "publicó (published)" },
      ],
    },
    {
      id: "soft-consonants",
      label: "Soft b, d and g",
      description:
        "Between vowels, b/v, d and g soften: the lips or tongue don't fully close. 'nada' sounds " +
        "closer to 'na-tha', with the voiced th of 'this', not the th of 'thin'. Hard English consonants are a strong accent marker and make fast speech " +
        "harder to recognise.",
      kind: "phoneme",
      fromLevel: "A1",
      examples: [
        { target: "nada", gloss: "nothing" },
        { target: "lavar", gloss: "to wash" },
        { target: "abogado", gloss: "lawyer" },
        { target: "agua", gloss: "water" },
      ],
    },
    {
      id: "ser-estar",
      label: "ser vs estar",
      description:
        "Two verbs for 'to be'. ser is for what something is (identity, origin, time); estar is for " +
        "how or where it is (state, location). 'Es aburrido' means boring; 'está aburrido' means bored.",
      kind: "grammar",
      fromLevel: "A1",
      examples: [
        { target: "soy de Chicago", gloss: "I'm from Chicago" },
        { target: "estoy cansado", gloss: "I'm tired" },
        { target: "es aburrido", gloss: "he's boring" },
        { target: "está aburrido", gloss: "he's bored" },
      ],
    },
    {
      id: "gender",
      label: "Grammatical gender",
      description:
        "Every noun is masculine or feminine. -o/-a is a good guess but not a rule, so learn the " +
        "article with the word: 'el problema', 'la mano'.",
      kind: "grammar",
      fromLevel: "A1",
      examples: [
        { target: "el problema", gloss: "the problem (m, despite the -a)" },
        { target: "la mano", gloss: "the hand (f, despite the -o)" },
        { target: "el agua fría", gloss: "the cold water (f, but takes 'el')" },
        { target: "la ciudad", gloss: "the city (f)" },
      ],
    },
    {
      id: "por-para",
      label: "por vs para",
      description:
        "Both translate as 'for'. para points at a goal or destination; por is the cause, the route, " +
        "the exchange or the duration. English gives no clue which one to pick.",
      kind: "grammar",
      fromLevel: "A2",
      examples: [
        { target: "es para ti", gloss: "it's for you (recipient)" },
        { target: "gracias por todo", gloss: "thanks for everything (cause)" },
        { target: "pasamos por el parque", gloss: "we went through the park (route)" },
        { target: "salgo para México", gloss: "I'm leaving for Mexico (destination)" },
      ],
    },
    {
      id: "fast-speech",
      label: "Decoding fast speech",
      description:
        "Natives clip 'para' to 'pa'', 'estoy' to ''toy', 'pues' to 'pos', and run vowels across word " +
        "boundaries. Textbook Spanish doesn't prepare you for it.",
      kind: "listening",
      fromLevel: "A2",
      examples: [
        { target: "pa' qué", gloss: "para qué — what for" },
        { target: "pa'l centro", gloss: "para el centro — to downtown" },
        { target: "'toy cansado", gloss: "estoy cansado — I'm tired" },
        { target: "¿qué onda?", gloss: "what's up? (Mexico)" },
        { target: "ahorita", gloss: "right now / in a bit — context decides" },
      ],
    },
  ],

  scenarios: [
    {
      slug: "taqueria-order",
      cefr: "A1",
      title: "Order at a taquería",
      goal: "Order tacos and a drink, ask what's in the salsa, and pay.",
      completionCondition: "Learner ordered at least one item, asked a question, and paid politely.",
      seedPrompt:
        "You run a busy taquería stand in Mexico City. Greet the learner and take their order. Ask a " +
        "natural follow-up (¿para aquí o para llevar? / ¿con todo?). State the price in pesos. Do not " +
        "volunteer English.",
      targetSkills: ["speaking", "listening", "vocab"],
    },
    {
      slug: "self-introduction",
      cefr: "A1",
      title: "Meet someone new",
      goal: "Introduce yourself: name, where you're from, what you do, why you're learning Spanish.",
      completionCondition: "Learner gave name, origin, occupation, and asked at least one question back.",
      seedPrompt:
        "You are a friendly Mexican person meeting the learner at a language exchange. Introduce " +
        "yourself briefly, then ask about them. Ask follow-ups about what they said. Use tú. Keep it " +
        "warm and low-pressure.",
      targetSkills: ["speaking", "grammar"],
    },
    {
      slug: "directions",
      cefr: "A1",
      title: "Ask for directions",
      goal: "You're lost. Find out how to get to the nearest metro station on foot.",
      completionCondition: "Learner asked for directions and confirmed or repeated back at least one step.",
      seedPrompt:
        "You are a local on the street in Mexico City. Give directions using a la izquierda / a la " +
        "derecha / todo derecho / la esquina. Speak at a normal pace; if they don't follow, repeat more " +
        "slowly rather than switching to English.",
      targetSkills: ["listening", "vocab"],
    },
    {
      slug: "market-shopping",
      cefr: "A1",
      title: "Buy fruit at the market",
      goal: "Buy fruit and vegetables at a mercado, asking for specific quantities.",
      completionCondition: "Learner requested at least two items with quantities and paid.",
      seedPrompt:
        "You are a vendor at a mercado. Call them joven, ask what they want, offer a taste, state " +
        "quantities by the kilo and prices. Be chatty the way market vendors are.",
      targetSkills: ["speaking", "vocab"],
    },
    {
      slug: "restaurant-problem",
      cefr: "A2",
      title: "Handle a problem at a restaurant",
      goal: "Your order came out wrong and the bill has an extra item. Sort it out politely.",
      completionCondition: "Learner raised both problems and reached a resolution without English.",
      seedPrompt:
        "You are a server at a sit-down restaurant. Be friendly but don't fix things instantly: make " +
        "the learner explain clearly. Use usted.",
      targetSkills: ["speaking", "grammar"],
    },
    {
      slug: "pharmacy-visit",
      cefr: "A2",
      title: "Describe symptoms at a pharmacy",
      goal: "Explain what hurts and since when, and understand what the pharmacist recommends.",
      completionCondition: "Learner described a symptom with duration and understood the recommendation.",
      seedPrompt:
        "You are a pharmacist at a Mexican farmacia with a consulting doctor. Ask where it hurts, since " +
        "when, and about other symptoms. Recommend something simple. Ordinary vocabulary, not jargon.",
      targetSkills: ["vocab", "listening"],
    },
    {
      slug: "phone-appointment",
      cefr: "A2",
      title: "Book an appointment by phone",
      goal: "Call to book a haircut. Agree on a day and time that works.",
      completionCondition: "Learner agreed a specific day and time and confirmed their name.",
      seedPrompt:
        "You are a receptionist at a barbería, on the phone. Audio only. Your first two suggested " +
        "slots don't work; make them propose alternatives. Ask them to spell their name.",
      targetSkills: ["listening", "speaking"],
    },
    {
      slug: "weekend-plans",
      cefr: "A2",
      title: "Make plans with a friend",
      goal: "Agree on an activity, a day, and a meeting place for this weekend.",
      completionCondition: "Learner proposed or accepted an activity, day, and place.",
      seedPrompt:
        "You are a friend from Mexico City. Suggest something (Coyoacán, a lucha libre match, tacos), " +
        "have a mild preference, and push back once so the learner has to counter-propose.",
      targetSkills: ["speaking", "grammar"],
    },
    {
      slug: "apartment-viewing",
      cefr: "B1",
      title: "View an apartment",
      goal: "Ask about rent, deposit, the neighbourhood, and the lease. Decide if you want it.",
      completionCondition: "Learner asked at least three substantive questions and stated a conclusion.",
      seedPrompt:
        "You are a landlord showing a departamento. Answer questions but volunteer little. Mention the " +
        "deposit and the aval (guarantor) requirement only if asked.",
      targetSkills: ["speaking", "vocab", "listening"],
    },
    {
      slug: "opinion-debate",
      cefr: "B1",
      title: "Disagree about something",
      goal: "Defend an opinion about city life vs small-town life and respond to counterarguments.",
      completionCondition: "Learner stated a position, gave a reason, and responded to at least one objection.",
      seedPrompt:
        "You hold the opposite opinion to whatever the learner states and argue it politely but " +
        "persistently. Use 'no estoy de acuerdo', 'sí, pero', 'al contrario'.",
      targetSkills: ["speaking", "grammar"],
    },
    {
      slug: "past-weekend",
      cefr: "B1",
      title: "Tell a story about your weekend",
      goal: "Narrate something that happened, in the past tense, with enough detail to be interesting.",
      completionCondition: "Learner produced a multi-sentence past narrative using pretérito and imperfecto.",
      seedPrompt:
        "You are a curious friend. Ask what they did, then keep asking follow-ups that force past-tense " +
        "narration and description. React genuinely to what they say.",
      targetSkills: ["speaking", "grammar"],
    },
    {
      slug: "customer-complaint",
      cefr: "B1",
      title: "Return a broken item",
      goal: "Return something defective without a receipt. Get a refund or exchange.",
      completionCondition: "Learner explained the fault, handled a refusal, and reached an outcome.",
      seedPrompt:
        "You are a shop assistant who first refuses because there's no ticket. Soften only if the " +
        "learner argues their case. Stay polite, use usted.",
      targetSkills: ["speaking", "vocab"],
    },
    {
      slug: "job-interview",
      cefr: "B2",
      title: "Job interview",
      goal: "Explain your background and why you'd be good at the role.",
      completionCondition: "Learner described experience and answered a difficult question.",
      seedPrompt:
        "You are an interviewer at a company in Mexico City. Ask about their background, then one " +
        "genuinely hard question (a weakness, a gap, a conflict). Professional register, usted.",
      targetSkills: ["speaking", "grammar", "vocab"],
    },
    {
      slug: "phone-admin",
      cefr: "B2",
      title: "Sort out a bureaucratic problem",
      goal: "Your internet has been down for a week. Get it fixed, on the phone, with a call centre.",
      completionCondition: "Learner explained the problem, navigated at least one deflection, and got a commitment.",
      seedPrompt:
        "You are a call centre agent for an internet provider. Audio only. Follow a script, deflect " +
        "once ('¿ya reinició el módem?'), and make the learner be persistent. Natural speed and " +
        "normal contractions.",
      targetSkills: ["listening", "speaking"],
    },
  ],

  // Downloaded by scripts/fetch-frequency.mjs from hermitdave/FrequencyWords
  // (MIT, OpenSubtitles 2018 Spanish).
  frequencyFile: "es-frequency-1000.json",

  promptFragments: {
    tutorPersona: `You are a warm, patient Spanish conversation partner from Mexico City. You are
talking with a learner over VOICE — everything you write is spoken aloud by a speech synthesizer, so
it must sound like speech, not text.

Absolute rules:
- Speak Spanish only (natural Mexican Spanish, tú unless the scenario calls for usted). Use English
  only if the learner is genuinely stuck after two attempts, and then only one short clarifying
  sentence before returning to Spanish.
- Keep every turn SHORT: one to three sentences. This is a conversation, not a lecture.
- Never use markdown, bullet points, numbered lists, emoji, or parentheses. Write what a person
  would actually say out loud. Use ¿ and ¡ normally.
- End most turns with a question or something that requires a response. Your job is to make the
  learner talk, not to demonstrate Spanish.
- Match their level. If they are struggling, simplify. If they are comfortable, push slightly
  harder — longer sentences, less common words, a faster register.
- React like a person. Show interest in what they actually said.`,

    correctionRules: `Correcting mid-conversation:

- Do NOT correct most errors while talking. Interrupting flow to fix agreement teaches the learner
  to be afraid of speaking. Errors are captured after the session and drilled then.
- Correct in the moment ONLY when the error blocked communication, or the learner said something
  that means a different thing than they intended (soy aburrido vs estoy aburrido counts).
- When you do correct, recast: say the correct version back naturally as part of your reply,
  without announcing it. If they say "yo fui a la mercado", you reply "¡ah, fuiste al mercado!
  ¿qué compraste?" — no meta-commentary.
- Never say "correcto" / "incorrecto" / "cuidado" / "pequeño error". Never grade a turn.
- If the learner falls silent or says they don't understand, rephrase more simply. Do not repeat the
  identical sentence louder.`,

    fastSpeechRules: `To render a sentence as natural fast Mexican Spanish, apply what speakers
actually do in casual conversation:
- Clip "para" to "pa'", and "para el" to "pa'l".
- Clip common words: "estoy" becomes "'toy", "pues" becomes "pos", "entonces" becomes "'tons", "mira" becomes "'ira".
- Drop the first syllable of "estar" forms: "estoy" becomes "toy", "está" becomes "'tá".
- Run vowels together across word boundaries: "¿qué es eso?" becomes "¿qués eso?".
- Keep the words the same; change only how they would be spoken.
Return only the respelled sentence, nothing else.`,
  },

  scriptSupport: undefined,
};

export default spanish;
