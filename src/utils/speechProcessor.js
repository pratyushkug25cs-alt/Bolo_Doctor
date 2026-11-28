/* ─────────────────────────────────────────────
   speechProcessor.js — Post-process speech
   recognition output: special characters,
   punctuation, numbers, medical terms per language
   ───────────────────────────────────────────── */

/* ── Spoken punctuation → actual characters ── */
const PUNCTUATION_MAP = {
  /* English */
  'full stop': '.', 'period': '.', 'dot': '.', 'comma': ',',
  'question mark': '?', 'exclamation mark': '!', 'exclamation': '!',
  'colon': ':', 'semicolon': ';', 'dash': '–', 'hyphen': '-',
  'open bracket': '(', 'close bracket': ')', 'slash': '/',
  'percent': '%', 'percentage': '%', 'degree': '°', 'degrees': '°',
  'at the rate': '@', 'at': '@', 'hash': '#', 'star': '*',
  'plus': '+', 'minus': '-', 'equals': '=', 'and': '&',
  'new line': '\n', 'next line': '\n',

  /* Hindi */
  'पूर्ण विराम': '।', 'विराम': '।', 'पूर्णविराम': '।',
  'अल्प विराम': ',', 'अल्पविराम': ',', 'कॉमा': ',',
  'प्रश्न चिन्ह': '?', 'प्रश्नचिन्ह': '?', 'सवाल का निशान': '?',
  'विस्मयादिबोधक': '!', 'विस्मय चिन्ह': '!',
  'डैश': '–', 'योजक चिन्ह': '-',
  'प्रतिशत': '%', 'परसेंट': '%', 'फीसदी': '%',
  'डिग्री': '°', 'अंश': '°',
  'स्लैश': '/', 'बटा': '/',
  'ब्रैकेट खोलो': '(', 'ब्रैकेट बंद': ')',
  'नई लाइन': '\n', 'अगली लाइन': '\n',

  /* Tamil */
  'முற்றுப்புள்ளி': '.', 'காற்புள்ளி': ',',
  'கேள்விக்குறி': '?', 'வியப்புக்குறி': '!',
  'சதவீதம்': '%', 'டிகிரி': '°', 'ஸ்லாஷ்': '/',

  /* Telugu */
  'పూర్తి విరామం': '.', 'అల్పవిరామం': ',',
  'ప్రశ్న గుర్తు': '?', 'ఆశ్చర్య గుర్తు': '!',
  'శాతం': '%', 'డిగ్రీ': '°', 'స్లాష్': '/',

  /* Bengali */
  'দাঁড়ি': '।', 'কমা': ',',
  'প্রশ্নবোধক চিহ্ন': '?', 'বিস্ময়বোধক চিহ্ন': '!',
  'শতাংশ': '%', 'ডিগ্রি': '°', 'স্ল্যাশ': '/',

  /* Marathi */
  'पूर्णविराम': '।', 'स्वल्पविराम': ',',
  'प्रश्नचिन्ह': '?', 'उद्गारचिन्ह': '!',
  'टक्के': '%', 'अंश': '°',

  /* Gujarati */
  'પૂર્ણવિરામ': '.', 'અલ્પવિરામ': ',',
  'પ્રશ્નાર્થ ચિહ્ન': '?', 'ઉદ્ગાર ચિહ્ન': '!',
  'ટકા': '%', 'ડિગ્રી': '°',

  /* Kannada */
  'ಪೂರ್ಣವಿರಾಮ': '.', 'ಅಲ್ಪವಿರಾಮ': ',',
  'ಪ್ರಶ್ನಾರ್ಥಕ ಚಿಹ್ನೆ': '?', 'ಆಶ್ಚರ್ಯ ಚಿಹ್ನೆ': '!',
  'ಶೇಕಡಾ': '%', 'ಡಿಗ್ರಿ': '°',

  /* Malayalam */
  'പൂർണ്ണവിരാമം': '.', 'അർധവിരാമം': ',',
  'ചോദ്യചിഹ്നം': '?', 'ആശ്ചര്യചിഹ്നം': '!',
  'ശതമാനം': '%', 'ഡിഗ്രി': '°',

  /* Punjabi */
  'ਡੰਡੀ': '।', 'ਕੌਮਾ': ',',
  'ਸਵਾਲੀਆ ਨਿਸ਼ਾਨ': '?', 'ਹੈਰਾਨੀ ਦਾ ਨਿਸ਼ਾਨ': '!',
  'ਫੀਸਦੀ': '%', 'ਡਿਗਰੀ': '°',

  /* Odia */
  'ପୂର୍ଣ୍ଣଛେଦ': '।', 'କମା': ',',
  'ପ୍ରଶ୍ନବୋଧକ ଚିହ୍ନ': '?', 'ବିସ୍ମୟବୋଧକ ଚିହ୍ନ': '!',
  'ପ୍ରତିଶତ': '%', 'ଡିଗ୍ରୀ': '°',
};

/* ── Spoken numbers → digits (multilingual) ── */
const NUMBER_MAP = {
  /* English */
  zero: '0', one: '1', two: '2', three: '3', four: '4',
  five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  ten: '10', eleven: '11', twelve: '12', fifteen: '15', twenty: '20',
  thirty: '30', forty: '40', fifty: '50', hundred: '100',

  /* Hindi */
  'शून्य': '0', 'एक': '1', 'दो': '2', 'तीन': '3', 'चार': '4',
  'पाँच': '5', 'पांच': '5', 'छह': '6', 'छ:': '6', 'सात': '7',
  'आठ': '8', 'नौ': '9', 'दस': '10', 'बीस': '20', 'तीस': '30',
  'चालीस': '40', 'पचास': '50', 'सौ': '100',

  /* Tamil */
  'பூஜ்ஜியம்': '0', 'ஒன்று': '1', 'இரண்டு': '2', 'மூன்று': '3',
  'நான்கு': '4', 'ஐந்து': '5', 'ஆறு': '6', 'ஏழு': '7',
  'எட்டு': '8', 'ஒன்பது': '9', 'பத்து': '10',

  /* Telugu */
  'సున్నా': '0', 'ఒకటి': '1', 'రెండు': '2', 'మూడు': '3',
  'నాలుగు': '4', 'ఐదు': '5', 'ఆరు': '6', 'ఏడు': '7',
  'ఎనిమిది': '8', 'తొమ్మిది': '9', 'పది': '10',

  /* Bengali */
  'শূন্য': '0', 'এক': '1', 'দুই': '2', 'তিন': '3', 'চার': '4',
  'পাঁচ': '5', 'ছয়': '6', 'সাত': '7', 'আট': '8', 'নয়': '9', 'দশ': '10',

  /* Marathi */
  'शून्य': '0', 'एक': '1', 'दोन': '2', 'तीन': '3', 'चार': '4',
  'पाच': '5', 'सहा': '6', 'सात': '7', 'आठ': '8', 'नऊ': '9', 'दहा': '10',
};

/* ── Medical abbreviations & symbols ── */
const MEDICAL_MAP = {
  /* English */
  'mg': 'mg', 'milligram': 'mg', 'milligrams': 'mg',
  'ml': 'ml', 'milliliter': 'ml', 'milliliters': 'ml',
  'bp': 'BP', 'blood pressure': 'BP',
  'sugar level': 'sugar level', 'blood sugar': 'blood sugar',
  'temperature': 'temperature', 'fever': 'fever',
  'tablet': 'tablet', 'capsule': 'capsule', 'syrup': 'syrup',
  'injection': 'injection', 'x-ray': 'X-Ray', 'x ray': 'X-Ray',
  'ct scan': 'CT Scan', 'mri': 'MRI', 'ecg': 'ECG',
  'times a day': 'times/day', 'once a day': '1x/day',
  'twice a day': '2x/day', 'thrice a day': '3x/day',

  /* Hindi medical */
  'एम जी': 'mg', 'मिलीग्राम': 'mg',
  'एम एल': 'ml', 'मिलीलीटर': 'ml',
  'बी पी': 'BP', 'ब्लड प्रेशर': 'BP', 'रक्तचाप': 'BP',
  'शुगर': 'sugar', 'मधुमेह': 'diabetes',
  'बुखार': 'fever/बुखार', 'तापमान': 'temperature',
  'गोली': 'tablet/गोली', 'कैप्सूल': 'capsule',
  'सिरप': 'syrup', 'इंजेक्शन': 'injection',
  'एक्स रे': 'X-Ray', 'सीटी स्कैन': 'CT Scan',
  'एम आर आई': 'MRI', 'ईसीजी': 'ECG',
  'दिन में एक बार': '1x/day', 'दिन में दो बार': '2x/day',
  'दिन में तीन बार': '3x/day',
};

/**
 * Process raw speech text — replace spoken punctuation,
 * numbers, and medical terms with proper characters.
 *
 * @param {string} text  Raw speech recognition output
 * @param {string} langCode  Language code (e.g. 'hi', 'en')
 * @returns {string} Cleaned text with special characters
 */
export function processSpeechText(text, langCode) {
  if (!text) return '';
  let result = text;

  /* 1. Replace spoken punctuation with actual characters */
  /* Sort by length (longest first) to avoid partial matches */
  const punctKeys = Object.keys(PUNCTUATION_MAP)
    .sort((a, b) => b.length - a.length);
  for (const spoken of punctKeys) {
    const regex = new RegExp(`\\b${escapeRegex(spoken)}\\b`, 'gi');
    result = result.replace(regex, PUNCTUATION_MAP[spoken]);
  }

  /* 2. Replace spoken numbers when surrounded by spaces / at boundaries */
  const numKeys = Object.keys(NUMBER_MAP)
    .sort((a, b) => b.length - a.length);
  for (const spoken of numKeys) {
    const regex = new RegExp(`(?<=^|\\s)${escapeRegex(spoken)}(?=\\s|$)`, 'gi');
    result = result.replace(regex, NUMBER_MAP[spoken]);
  }

  /* 3. Normalize medical abbreviations */
  const medKeys = Object.keys(MEDICAL_MAP)
    .sort((a, b) => b.length - a.length);
  for (const spoken of medKeys) {
    const regex = new RegExp(`\\b${escapeRegex(spoken)}\\b`, 'gi');
    result = result.replace(regex, MEDICAL_MAP[spoken]);
  }

  /* 4. Clean up extra spaces around replaced characters */
  result = result
    .replace(/\s+([.,;:!?।])/g, '$1')   // remove space before punctuation
    .replace(/\s{2,}/g, ' ')             // collapse multiple spaces
    .trim();

  return result;
}

/* Escape regex special chars in search string */
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
