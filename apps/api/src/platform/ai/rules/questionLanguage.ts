/**
 * Turns the ways people really type a question (Tamil in Latin letters, other
 * names for the same thing, spelling mistakes) into the plain English words
 * the assistant's keyword matching knows. Used for matching only: the question
 * itself is never changed for the person or for an external model.
 */

/** Other English names for something the catalogs already list. */
const SYNONYMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:salary|pay) slips?\b/g, 'payslip'],
  [/\bcompensatory off\b/g, 'comp off'],
  [/\b(?:tommorow|tommorrow|tomorow|tmrw|tmr)\b/g, 'tomorrow'],
];

/** Tamil (Latin letters) → English. Several spellings per word are normal. */
const TANGLISH: ReadonlyArray<readonly [readonly string[], string]> = [
  // Dates
  [['naalannaiku', 'naalannaikku', 'nalannaiku', 'naalanniku'], 'day after tomorrow'],
  [
    [
      'naalaiku',
      'naalaikku',
      'nalaiku',
      'nalaikku',
      'naalaki',
      'nalaki',
      'naalaiki',
      'naaliku',
      'naalai',
    ],
    'tomorrow',
  ],
  [['innaiku', 'innaikku', 'inaiku', 'inaikku', 'inniku', 'innikku', 'innaiki', 'indru'], 'today'],
  [['naal'], 'days'],
  [['arai'], 'half'],
  [['kaalai', 'kaalaila', 'kalaila'], 'morning'],
  [['madhiyam', 'mathiyam'], 'afternoon'],
  [['adutha', 'aduththa'], 'next'],
  [['thingal', 'thingalkizhamai'], 'monday'],
  [['sevvai', 'sevvaikizhamai'], 'tuesday'],
  [['budhan', 'budhankizhamai'], 'wednesday'],
  [['viyazhan', 'viyazhankizhamai'], 'thursday'],
  [['velli', 'vellikizhamai'], 'friday'],
  [['sani', 'sanikizhamai'], 'saturday'],
  [['nyayiru', 'gnayiru', 'nyayitrukizhamai'], 'sunday'],
  // Question words
  [['epdi', 'eppadi', 'epadi', 'yepdi', 'yeppadi'], 'how'],
  [['enga', 'engae', 'yenga'], 'where'],
  [['enna', 'yenna', 'ennanu'], 'what'],
  [['yaar', 'yaaru', 'yaru'], 'who'],
  [['eppo', 'epo', 'eppodhu', 'yeppo'], 'when'],
  [['evlo', 'evlavu', 'evvalavu', 'ethana', 'ethanai', 'yevlo'], 'how many'],
  [['yen', 'yaen'], 'why'],
  [['mudiyuma', 'mudiuma', 'irukka', 'iruka'], 'can'],
  // Not wanting something
  [['vendaam', 'vendam', 'venaam', 'venam', 'vaendaam'], 'not'],
  // People and filler
  [['naan', 'naa', 'enaku', 'enakku', 'ennoda', 'ennudaiya'], 'my'],
  [
    [
      'venum',
      'vendum',
      'vaenum',
      'pannanum',
      'pannuradhu',
      'pannurathu',
      'panrathu',
      'panradhu',
      'panna',
      'pannu',
      'pannuga',
      'pannunga',
      'edukanum',
      'edukkanum',
      'eduka',
      'edukka',
      'podanum',
      'poda',
      'podradhu',
      'paakanum',
      'paakkanum',
      'paaka',
      'paakka',
      'kaattu',
      'sollu',
      'sollunga',
    ],
    'want',
  ],
  [['irukku', 'iruku', 'iruki', 'aagum', 'aachu', 'na', 'nu', 'ah', 'oru', 'indha', 'andha'], 'is'],
  // Things
  [['leavu', 'liv', 'leev', 'vidumurai'], 'leave'],
  [['sambalam', 'sampalam'], 'salary'],
  [['maasam', 'masam'], 'month'],
  [['vaaram', 'varam'], 'week'],
];

const TANGLISH_WORDS = new Map(
  TANGLISH.flatMap(([spellings, english]) => spellings.map((s) => [s, english] as const)),
);

/** On their own these are too close to English words or names to prove the question is Tamil. */
const WEAK_WORDS = new Set(['na', 'nu', 'ah', 'liv', 'yen', 'enga', 'varam', 'poda', 'iruki']);

/** Shorter words have too many neighbours one letter away ("lease" is not "leave"). */
const MIN_TYPO_LENGTH = 6;

/** True when the words differ by one added, missing, changed or swapped letter. */
export function isOneTypoApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }
  const leftA = endA - start + 1;
  const leftB = endB - start + 1;
  if (leftA <= 1 && leftB <= 1) return true;
  return leftA === 2 && leftB === 2 && a[start] === b[endB] && a[endA] === b[start];
}

/** The one known word a misspelling can stand for; undefined when none or several fit. */
function correctTypo(word: string, vocabulary: ReadonlySet<string>): string | undefined {
  if (word.length < MIN_TYPO_LENGTH || vocabulary.has(word) || /\d/.test(word)) return undefined;
  let found: string | undefined;
  for (const known of vocabulary) {
    // The first letter is rarely mistyped; requiring it avoids unrelated neighbours.
    if (known.length < MIN_TYPO_LENGTH || known[0] !== word[0]) continue;
    if (!isOneTypoApart(word, known)) continue;
    if (found) return undefined;
    found = known;
  }
  return found;
}

export interface UnderstoodQuestion {
  /** The question in the words keyword matching uses. */
  text: string;
  /** The person wrote in Tamil with Latin letters. */
  tanglish: boolean;
  /** A word was guessed from a spelling mistake. */
  corrected: boolean;
}

export function understandQuestion(
  message: string,
  vocabulary: ReadonlySet<string>,
): UnderstoodQuestion {
  let text = message.toLowerCase();
  for (const [pattern, replacement] of SYNONYMS) text = text.replace(pattern, replacement);

  const tanglish = (text.match(/[a-z]+/g) ?? []).some(
    (word) => TANGLISH_WORDS.has(word) && !WEAK_WORDS.has(word),
  );
  let corrected = false;
  // Only runs of letters are replaced, so dates and punctuation survive.
  text = text.replace(/[a-z]+/g, (word) => {
    const english = tanglish ? TANGLISH_WORDS.get(word) : undefined;
    if (english) return english;
    const fixed = correctTypo(word, vocabulary);
    if (!fixed) return word;
    corrected = true;
    return fixed;
  });
  return { text, tanglish, corrected };
}
