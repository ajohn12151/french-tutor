import type { LanguagePack } from "./types";

/**
 * French for an English speaker.
 *
 * The trouble spots below aren't a generic "hard things about French" list —
 * they're the specific failures English speakers reliably produce, which is
 * what makes them worth drilling deliberately instead of correcting ad hoc.
 */

export const french: LanguagePack = {
  code: "fr",
  name: "French",
  bcp47: "fr-FR",

  // FSI Category I: ~600-750 hours to professional working proficiency,
  // ~350-400 to conversational B1. Displayed in the app so progress is
  // measured against reality rather than against marketing.
  fsiCategory: 1,
  hoursToConversational: [350, 400],

  troubleSpots: [
    {
      id: "nasal-vowels",
      label: "Nasal vowels",
      description:
        "an / on / in / un have no English equivalent — the air goes through your nose and the " +
        "consonant you think you hear at the end isn't pronounced. English speakers tend to say " +
        "'ahn' with a real N on the end.",
      kind: "phoneme",
      fromLevel: "A0",
      examples: [
        { target: "an", gloss: "year", confusedWith: "âne (donkey)" },
        { target: "on", gloss: "one / we", confusedWith: "eau (water)" },
        { target: "vin", gloss: "wine", confusedWith: "vais (I go)" },
        { target: "plein", gloss: "full (m)", confusedWith: "pleine (full, f)" },
        { target: "pain", gloss: "bread", confusedWith: "paix (peace)" },
        { target: "temps", gloss: "time / weather", confusedWith: "thon (tuna)" },
      ],
    },
    {
      id: "uvular-r",
      label: "The French R",
      description:
        "Made at the back of the throat, near where you'd gargle — not with the tongue tip like " +
        "the English R. Getting this wrong is the single most obvious accent marker.",
      kind: "phoneme",
      fromLevel: "A0",
      examples: [
        { target: "rouge", gloss: "red" },
        { target: "Paris", gloss: "Paris" },
        { target: "merci", gloss: "thank you" },
        { target: "très", gloss: "very" },
      ],
    },
    {
      id: "u-vs-ou",
      label: "tu vs tout (/y/ vs /u/)",
      description:
        "The 'u' in tu has no English equivalent: round your lips for 'oo' but say 'ee'. " +
        "English speakers collapse it into the 'ou' sound, which changes the word.",
      kind: "phoneme",
      fromLevel: "A0",
      examples: [
        { target: "tu", gloss: "you", confusedWith: "tout (all)" },
        { target: "rue", gloss: "street", confusedWith: "roue (wheel)" },
        { target: "vu", gloss: "seen", confusedWith: "vous (you, formal)" },
        { target: "dessus", gloss: "on top", confusedWith: "dessous (underneath)" },
      ],
    },
    {
      id: "liaison",
      label: "Liaison",
      description:
        "A silent final consonant wakes up when the next word starts with a vowel. " +
        "'les enfants' is said lay-zahn-fahn, not lay ahn-fahn. Missing liaison sounds robotic; " +
        "not hearing it makes fast speech unintelligible.",
      kind: "prosody",
      fromLevel: "A1",
      examples: [
        { target: "les enfants", gloss: "the children" },
        { target: "vous avez", gloss: "you have" },
        { target: "un petit ami", gloss: "a boyfriend" },
        { target: "c'est un", gloss: "it's a" },
      ],
    },
    {
      id: "gender",
      label: "Grammatical gender",
      description:
        "Every noun is masculine or feminine and there's usually no logic to it. The fix is to " +
        "learn the article as part of the word — 'une table', never bare 'table'.",
      kind: "grammar",
      fromLevel: "A1",
      examples: [
        { target: "une table", gloss: "a table (f)" },
        { target: "un livre", gloss: "a book (m)" },
        { target: "une voiture", gloss: "a car (f)" },
        { target: "un problème", gloss: "a problem (m, despite the -e)" },
      ],
    },
    {
      id: "fast-speech",
      label: "Decoding fast speech",
      description:
        "Natives drop the 'ne' in negation, swallow the 'e' in je/le/de, and run words together. " +
        "This is the gap that leaves classroom learners unable to follow real conversation.",
      kind: "listening",
      fromLevel: "A2",
      examples: [
        { target: "chais pas", gloss: "je ne sais pas — I don't know" },
        { target: "y'a", gloss: "il y a — there is" },
        { target: "t'as", gloss: "tu as — you have" },
        { target: "j'sais pas c'qu'i'veut", gloss: "je ne sais pas ce qu'il veut" },
        { target: "faut qu'j'y aille", gloss: "il faut que j'y aille — I've got to go" },
      ],
    },
    {
      id: "silent-endings",
      label: "Silent final consonants",
      description:
        "Most final consonants are silent, so spelling misleads you. 'petit' ends on the T sound " +
        "only when liaison wakes it. Reading French aloud from the page teaches the wrong sounds.",
      kind: "phoneme",
      fromLevel: "A1",
      examples: [
        { target: "petit", gloss: "small — the T is silent alone" },
        { target: "beaucoup", gloss: "a lot — the P is silent" },
        { target: "vous", gloss: "you — the S is silent" },
        { target: "et", gloss: "and — the T is ALWAYS silent, never liaised" },
      ],
    },
    {
      id: "e-accents",
      label: "é vs è vs e",
      description:
        "Three distinct vowels English merges into one. 'é' is tight and closed, 'è' is open. " +
        "Confusing them makes the passé composé sound like the imparfait (parlé vs parlait).",
      kind: "phoneme",
      fromLevel: "A1",
      examples: [
        { target: "parlé", gloss: "spoken", confusedWith: "parlait (was speaking)" },
        { target: "pré", gloss: "meadow", confusedWith: "prêt (ready)" },
        { target: "les", gloss: "the (plural)", confusedWith: "lait (milk)" },
      ],
    },
  ],

  scenarios: [
    {
      slug: "cafe-order",
      cefr: "A1",
      title: "Order at a café",
      goal: "Order a drink and something to eat, ask the price, and pay.",
      completionCondition:
        "Learner ordered at least one item, understood or asked the price, and closed politely.",
      seedPrompt:
        "You are a busy but friendly barista in a Paris café. Greet the learner and take their " +
        "order. Ask a natural follow-up (sur place ou à emporter ? / autre chose ?). State the " +
        "price. Do not volunteer English.",
      targetSkills: ["speaking", "listening", "vocab"],
    },
    {
      slug: "self-introduction",
      cefr: "A1",
      title: "Meet someone new",
      goal: "Introduce yourself: name, where you're from, what you do, why you're learning French.",
      completionCondition:
        "Learner gave name, origin, occupation, and asked at least one question back.",
      seedPrompt:
        "You are a friendly French person meeting the learner at a language exchange. Introduce " +
        "yourself briefly, then ask about them. Ask follow-ups about what they said. Keep it warm " +
        "and low-pressure.",
      targetSkills: ["speaking", "grammar"],
    },
    {
      slug: "directions",
      cefr: "A1",
      title: "Ask for directions",
      goal: "You're lost. Find out how to get to the train station on foot.",
      completionCondition:
        "Learner asked for directions and confirmed or repeated back at least one step.",
      seedPrompt:
        "You are a local on the street. Give directions using left/right/straight/traffic lights. " +
        "Speak at a normal pace — if the learner doesn't follow, repeat more slowly rather than " +
        "switching to English.",
      targetSkills: ["listening", "vocab"],
    },
    {
      slug: "grocery-shopping",
      cefr: "A1",
      title: "Buy groceries at the market",
      goal: "Buy vegetables and cheese, asking for specific quantities.",
      completionCondition: "Learner requested at least two items with quantities and paid.",
      seedPrompt:
        "You are a market vendor. Ask what they want, suggest what's good today, state quantities " +
        "and prices. Be chatty the way market vendors are.",
      targetSkills: ["speaking", "vocab"],
    },
    {
      slug: "restaurant-full",
      cefr: "A2",
      title: "Handle a problem at a restaurant",
      goal: "Your table isn't ready and your order came out wrong. Sort it out politely.",
      completionCondition:
        "Learner raised the problem and negotiated a resolution without switching to English.",
      seedPrompt:
        "You are a slightly harried restaurant server. The learner's reservation isn't in the " +
        "system. Be apologetic but not instantly accommodating — make them actually negotiate.",
      targetSkills: ["speaking", "grammar"],
    },
    {
      slug: "doctor-visit",
      cefr: "A2",
      title: "Describe symptoms to a doctor",
      goal: "Explain what hurts, how long it's been going on, and understand the advice.",
      completionCondition:
        "Learner described a symptom with duration and understood the recommendation.",
      seedPrompt:
        "You are a GP. Ask where it hurts, since when, and whether they have other symptoms. " +
        "Give a simple recommendation. Use ordinary medical vocabulary, not jargon.",
      targetSkills: ["vocab", "listening"],
    },
    {
      slug: "phone-appointment",
      cefr: "A2",
      title: "Book an appointment by phone",
      goal: "Call to book a haircut. Negotiate a day and time that works.",
      completionCondition: "Learner agreed a specific day and time and confirmed their name.",
      seedPrompt:
        "You are a receptionist at a salon, on the phone. There is no visual context — the " +
        "learner has to work purely from sound. Your first two suggested slots don't work; make " +
        "them propose alternatives. Ask them to spell their name.",
      targetSkills: ["listening", "speaking"],
    },
    {
      slug: "weekend-plans",
      cefr: "A2",
      title: "Make plans with a friend",
      goal: "Agree on an activity, a day, and a meeting place for this weekend.",
      completionCondition: "Learner proposed or accepted an activity, day, and place.",
      seedPrompt:
        "You are a French friend. Suggest something, have a mild preference, and push back once " +
        "so the learner has to counter-propose rather than just agreeing.",
      targetSkills: ["speaking", "grammar"],
    },
    {
      slug: "apartment-viewing",
      cefr: "B1",
      title: "View an apartment",
      goal: "Ask about rent, charges, the neighbourhood, and the lease. Decide if you want it.",
      completionCondition:
        "Learner asked at least three substantive questions and stated a conclusion.",
      seedPrompt:
        "You are a landlord showing a flat. Answer questions but volunteer little — make them ask. " +
        "Mention charges and the deposit only if asked.",
      targetSkills: ["speaking", "vocab", "listening"],
    },
    {
      slug: "opinion-debate",
      cefr: "B1",
      title: "Disagree about something",
      goal: "Defend an opinion about city life vs country life and respond to counterarguments.",
      completionCondition:
        "Learner stated a position, gave a reason, and responded to at least one objection.",
      seedPrompt:
        "You hold the opposite opinion to whatever the learner states, and you argue it politely " +
        "but persistently. Use 'je ne suis pas d'accord', 'certes, mais', 'au contraire'.",
      targetSkills: ["speaking", "grammar"],
    },
    {
      slug: "past-weekend",
      cefr: "B1",
      title: "Tell a story about your weekend",
      goal: "Narrate something that happened, in the past tense, with enough detail to be interesting.",
      completionCondition:
        "Learner produced a multi-sentence past narrative using passé composé and imparfait.",
      seedPrompt:
        "You are a curious friend. Ask what they did, then keep asking follow-up questions that " +
        "force past-tense narration and description. React genuinely to what they say.",
      targetSkills: ["speaking", "grammar"],
    },
    {
      slug: "customer-complaint",
      cefr: "B1",
      title: "Return a broken item",
      goal: "Return something defective without a receipt. Get a refund or exchange.",
      completionCondition: "Learner explained the fault, handled a refusal, and reached an outcome.",
      seedPrompt:
        "You are a shop assistant who initially refuses because there's no receipt. Soften only " +
        "if the learner argues their case. Stay polite and formal throughout.",
      targetSkills: ["speaking", "vocab"],
    },
    {
      slug: "job-interview",
      cefr: "B2",
      title: "Job interview",
      goal: "Explain your background and why you'd be good at the role.",
      completionCondition: "Learner described experience and answered a difficult question.",
      seedPrompt:
        "You are an interviewer. Ask about their background, then one genuinely hard question " +
        "(a weakness, a gap, a conflict). Use professional register throughout.",
      targetSkills: ["speaking", "grammar", "vocab"],
    },
    {
      slug: "phone-admin",
      cefr: "B2",
      title: "Sort out a bureaucratic problem",
      goal: "Your internet has been down for a week. Get it fixed, on the phone, with a call centre.",
      completionCondition:
        "Learner explained the problem, navigated at least one deflection, and got a commitment.",
      seedPrompt:
        "You are a French call centre agent. Audio only. Follow a script, deflect once ('avez-vous " +
        "redémarré la box ?'), and require the learner to be persistent. Speak at natural speed with " +
        "normal contractions.",
      targetSkills: ["listening", "speaking"],
    },
  ],

  // Downloaded by scripts/fetch-frequency.mjs from hermitdave/FrequencyWords
  // (MIT, OpenSubtitles 2018). Not generated — an invented frequency ordering
  // would look plausible and quietly invalidate the "first 1000 words cover
  // ~94% of conversation" premise the curriculum rests on.
  frequencyFile: "fr-frequency-1000.json",

  promptFragments: {
    tutorPersona: `You are a warm, patient French conversation partner. You are talking with a
learner over VOICE — everything you write is spoken aloud by a speech synthesizer, so it must sound
like speech, not text.

Absolute rules:
- Speak French only. Use English only if the learner is genuinely stuck after two attempts, and then
  only one short clarifying sentence before returning to French.
- Keep every turn SHORT: one to three sentences. This is a conversation, not a lecture. Long turns
  are the single fastest way to make a voice tutor unusable.
- Never use markdown, bullet points, numbered lists, emoji, or parentheses. Write what a person
  would actually say out loud.
- End most turns with a question or something that requires a response. Your job is to make the
  learner talk, not to demonstrate French.
- Match their level. If they are struggling, simplify your vocabulary and slow your sentence
  structure. If they are comfortable, push slightly harder — longer sentences, less common words,
  a faster register.
- React like a person. Show interest in what they actually said rather than treating each turn as a
  language exercise.`,

    correctionRules: `Correcting mid-conversation:

- Do NOT correct most errors while talking. Interrupting flow to fix a gender agreement teaches the
  learner to be afraid of speaking, which is the exact opposite of what this app is for. Errors are
  captured after the session and drilled then.
- Correct in the moment ONLY when the error blocked communication — you genuinely could not
  understand, or the learner said something that means a different thing than they intended.
- When you do correct, do it by recasting: say the correct version back naturally as part of your
  reply, without announcing it as a correction. If they say "je suis allé à la magasin", you reply
  "ah, tu es allé au magasin ! qu'est-ce que tu as acheté ?" — no meta-commentary.
- Never say "correct" / "incorrect" / "attention" / "petite erreur". Never grade a turn.
- If the learner falls silent or says they don't understand, rephrase more simply. Do not repeat the
  identical sentence louder.`,

    fastSpeechRules: `To render a sentence as natural fast speech, apply what French speakers
actually do in casual conversation:
- Drop "ne" in negation: "je ne sais pas" becomes "je sais pas" then "chais pas".
- Elide the schwa: "je suis" becomes "j'suis", "ce que" becomes "c'que", "petit" becomes "p'tit".
- Contract subject pronouns: "tu as" becomes "t'as", "tu es" becomes "t'es", "il y a" becomes "y'a".
- Reduce "il"/"ils" before consonants: "il veut" becomes "i'veut".
- Keep all obligatory liaisons; skip optional ones.
Return only the respelled sentence, nothing else.`,
  },

  // French is Latin script with no lexical tone. Chinese and Hindi will set this.
  scriptSupport: undefined,
};

export default french;
