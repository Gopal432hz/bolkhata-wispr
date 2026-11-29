// BolKhata parser: turns one dictated or typed sentence into a structured
// ledger intent. Never saves anything; ambiguity returns a clarification.
// Shared between the browser app and node tests.
//
// INTEGRATION CONTRACT (additive; existing parse()/formatRupees()/MAX_RUPEES unchanged)
//
// parse(text, knownCustomers) -> { ok:true, intent:{customer,paise,type,note} }
//   or { ok:false, reason, detail, candidates? }. Existing reasons: empty,
//   conflicting_type, no_type, no_amount, no_customer. NEW reasons (all ok:false,
//   caller must ask the owner, nothing may be saved):
//     ambiguous_amount  candidates = distinct paise values found (e.g. "100 200")
//     ambiguous_name    candidates = >=2 known customers sharing the typed first name
//     ambiguous_date    candidates = [] or ISO strings; "kal"/"parso" = past OR future,
//                       "5/6" = 5 Jun or 6 May, impossible dates are invalid_date
//     invalid_date
//   A number directly followed by a unit (e.g. "2 kilo", "500 g") is a quantity, not money,
//   unless it sits next to "rs". Direction rules are unchanged: money received is
//   'repayment' (reduces balance), never flipped by wording around names or goods.
//
// parseDate(text, todayISO?) -> {ok:true, iso} | {ok:false, reason:'ambiguous_date'|
//   'invalid_date'|'no_date'|'no_today', candidates:[iso...]}
//
// applyCorrection(intent, correction, knownCustomers?) -> {ok:true, intent, changed:[...],
//   previous:{field:oldValue}} | {ok:false, reason, detail}. correction is an owner
//   sentence ("nahi 150 hai", "naam Suresh", "jama nahi udhaar") or an object
//   {customer?, paise?, type?}. Only fields the owner names change; type NEVER flips
//   unless the owner states a type; conflicting/ambiguous corrections ask instead.
//   The input intent is not mutated; the caller applies the returned intent via the ledger.
//
// parseRestock(text, opts?) -> restock/brand extraction for Hindi/English/Hinglish/Devanagari.
//   opts: { knownBrands:[string], explicit:{item,brand,pack,quantity}, requireRestockCue:true }
//   explicit values (owner-typed form fields; string or {size,unit}/{count,unit}) are always
//   preserved and never overwritten; a differing spoken value is only reported in warnings.
//   Success: { ok:true, intent, review:[], warnings:[] } where intent =
//     { kind:'restock', item, brand, pack:{size,unit}|null, packText, quantity:{count,unit}|null,
//       quantityText, requestCount:number|null, cues:['stockout'|'request'|'order'...],
//       inferred:[field...], note }
//   packText/quantityText are display strings, ready for stock.add({pack,quantity}).
//   unit for pack is g|kg|ml|l ; quantity unit is packet|box|bottle|piece|dozen|bori|dabba|
//   carton|sachet|strip|g|kg|ml|l|null. inferred lists heuristic choices to show for confirmation
//   (e.g. 'quantity' when a bare measure with no brand is read as loose quantity).
//   Needs review: { ok:false, reason:'needs_review', detail, intent:<draft, ambiguous fields
//   left null/empty>, review:[{fields:[...], reason, detail, options:[...]}], warnings }.
//   review reasons: ambiguous_pack, ambiguous_quantity, ambiguous_number, implausible_quantity,
//   fractional_count, zero_quantity, ambiguous_request_count, ambiguous_brand, brand_item_boundary,
//   brand_unclear, item_missing (only when neither item nor brand is known; a brand-only
//   request such as "Amul 2 packet" is allowed with item ''). Other failures: { ok:false, reason:'empty'|'not_restock', detail }.
//   Owner corrections: re-call parseRestock(sameText, {explicit:{...fixedFields}}); a review is
//   cleared when the owner supplies any field it lists.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BolKhataParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CREDIT_WORDS = [
    'udhaar', 'udhar', 'udhaar diya', 'credit', 'sold', 'becha',
    'likho', 'likh do', 'khata mein likho', 'baaki', 'baki',
    'उधार', 'उधार दिया', 'बेचा', 'बाकी', 'लिखो', 'लिख दो'
  ];
  var REPAY_WORDS = [
    'jama', 'jama kiya', 'jama kiye', 'vasooli', 'wapas', 'wapas diya',
    'repayment', 'received', 'paid', 'paid back', 'chukaya', 'de diya',
    'mil gaye', 'mile', 'chuka', 'chukaye', 'lauta', 'lautaye', 'lautaaye', 'vasool', 'bhej', 'bheje', 'aaye', 'aae', 'aaya', 'चुकाए', 'चुका', 'लौटाए', 'लौटा', 'वसूल', 'मिले', 'आए',
    'जमा', 'जमा किया', 'जमा किए', 'वसूली', 'वापस', 'वापस दिया', 'चुकाया', 'दे दिया'
  ];

  var NUMBER_WORDS = {
    'ek': 1, 'do': 2, 'teen': 3, 'char': 4, 'paanch': 5, 'chhe': 6,
    'saat': 7, 'aath': 8, 'nau': 9, 'das': 10, 'gyarah': 11, 'barah': 12,
    'terah': 13, 'chaudah': 14, 'pandrah': 15, 'solah': 16, 'satrah': 17,
    'atharah': 18, 'unnis': 19, 'bees': 20, 'tees': 30, 'chalis': 40,
    'pachas': 50, 'pachaas': 50, 'saath': 60, 'sattar': 70, 'assi': 80, 'nabbe': 90,
    'chalees': 40, 'pensath': 65, 'pachattar': 75, 'pachasi': 85, 'pachanve': 95,
    'dedh': 1.5, 'dhai': 2.5, 'dhaai': 2.5, 'डेढ': 1.5, 'ढाई': 2.5,
    'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6,
    'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10, 'eleven': 11,
    'twelve': 12, 'thirteen': 13, 'fourteen': 14, 'fifteen': 15,
    'sixteen': 16, 'seventeen': 17, 'eighteen': 18, 'nineteen': 19,
    'twenty': 20, 'thirty': 30, 'forty': 40, 'fifty': 50, 'sixty': 60,
    'seventy': 70, 'eighty': 80, 'ninety': 90,
    'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6,
    'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'ग्यारह': 11, 'बारह': 12,
    'तेरह': 13, 'चौदह': 14, 'पंद्रह': 15, 'सोलह': 16, 'सत्रह': 17,
    'अठारह': 18, 'उन्नीस': 19, 'बीस': 20, 'तीस': 30, 'चालीस': 40,
    'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
    'adhai': 2.5, 'अढ़ाई': 2.5, 'chhah': 6, 'cheh': 6, 'che': 6, 'chhey': 6, 'chhah ': 6, 'pachhtar': 75, 'पन्द्रह': 15, 'पच्चीस': 25,
    'pachees': 25, 'pachchis': 25, 'pacchis': 25, 'ikkis': 21, 'baais': 22, 'teis': 23, 'chaubis': 24, 'chhabbis': 26, 'sattais': 27, 'atthais': 28, 'untis': 29,
    'डेढ़': 1.5
  };
  // Fractions that only make sense in front of a scale word (aadha lakh, dedh hazar, saade teen sau, paun sau).
  var FRAC_WORDS = { 'aadha': 0.5, 'adha': 0.5, 'aadhi': 0.5, 'आधा': 0.5, 'आधी': 0.5 };
  var PREFIX_WORDS = { 'sawa': 0.25, 'सवा': 0.25, 'saade': 0.5, 'sade': 0.5, 'saadhe': 0.5, 'साढ़े': 0.5, 'साड़े': 0.5, 'paun': -0.25, 'pauna': -0.25, 'paune': -0.25, 'पौन': -0.25, 'पौने': -0.25 };
  var MULTIPLIERS = { 'sau': 100, 'hazaar': 1000, 'hazar': 1000, 'hundred': 100, 'thousand': 1000, 'lakh': 100000, 'lakhs': 100000, 'lac': 100000, 'lacs': 100000, 'सौ': 100, 'हजार': 1000, 'हज़ार': 1000, 'लाख': 100000, 'crore': 10000000, 'crores': 10000000, 'karod': 10000000, 'karor': 10000000, 'करोड़': 10000000, 'करोड': 10000000, 'million': 1000000, 'billion': 1000000000 };
  var PAISE_WORDS = ['paise', 'paisa', 'पैसे', 'पैसा'];
  // Spoken Hindi 1-99 (Roman spelling variants and Devanagari, with or without nukta). Names that
  // double as short number words ("sat", "tis", "bis", "tera") are deliberately left out.
  var HINDI_NUMBER_TABLE = [
    [1, 'ek एक'], [2, 'do दो'], [3, 'teen तीन'], [4, 'char chaar chaar चार'], [5, 'paanch panch paach pach पांच पाँच पाच'], [6, 'chhe chhah cheh che chhey chhai छह छः छे छ'],
    [7, 'saat सात'], [8, 'aath आठ'], [9, 'nau नौ'], [10, 'das दस'],
    [11, 'gyarah gyaarah giyarah ग्यारह'], [12, 'barah baarah बारह'], [13, 'terah तेरह'], [14, 'chaudah chaudaha चौदह'], [15, 'pandrah pandraah pandra पंद्रह पन्द्रह'],
    [16, 'solah sola सोलह'], [17, 'satrah sattrah सत्रह'], [18, 'atharah athaarah athara अठारह'], [19, 'unnis unnees unis unees unniss उन्नीस'],
    [20, 'bees बीस'], [21, 'ikkis ikkees ikkeis ikis ikkiss ikkisa इक्कीस इक्कीस'], [22, 'baais baaees bais baees bayis बाईस'], [23, 'teis teeis teyis tayees तेईस'],
    [24, 'chaubis chaubees chaubeesh chobis चौबीस'], [25, 'pachis pachees pachchis pacchis pachchees pachiss पच्चीस पचीस पच्चिस'],
    [26, 'chhabbis chabbis chhabbees chhabis छब्बीस'], [27, 'sattais sattaees sataees satais सत्ताईस'], [28, 'atthais attaees athais athaees अट्ठाईस अठाईस'],
    [29, 'untis unatees unatis unttis untees उनतीस'],
    [30, 'tees तीस'], [31, 'ikattis ikatees ikatis इकतीस'], [32, 'battis battees batees बत्तीस'], [33, 'taintis tentis taintees tentees तैंतीस'],
    [34, 'chauntis chauntees chautis चौंतीस'], [35, 'paintis pentis paintees पैंतीस'], [36, 'chhattis chhatees chhattees chattis छत्तीस'], [37, 'saintis sentis saintees सैंतीस'],
    [38, 'adtis adatis artis अड़तीस'], [39, 'untalis unchalis untaalis unatalis उनतालीस'],
    [40, 'chalis chaalis chalees chaalees चालीस'], [41, 'iktalis iktaalis ikatalis इकतालीस'], [42, 'bayalis byalis bayaalis बयालीस'], [43, 'tetalis taitalis tetaalis तैंतालीस'],
    [44, 'chauvalis chavalis chauvaalis चवालीस चौवालीस'], [45, 'paintalis paitalis paintaalis पैंतालीस'], [46, 'chhiyalis chiyalis chhiyaalis छियालीस'], [47, 'saintalis saitalis सैंतालीस'],
    [48, 'adtalis adtaalis अड़तालीस'], [49, 'unchas unanchas unnchas उनचास'],
    [50, 'pachas pachaas pachaash पचास'], [51, 'ikyavan ikyawan ikkyavan इक्यावन'], [52, 'baavan bavan baawan bawan बावन'], [53, 'tirpan tirepan trepan tirpaan तिरपन'],
    [54, 'chauvan chauwan chaavan चौवन'], [55, 'pachpan pachpaan pachapan पचपन'], [56, 'chhappan chappan chhapan छप्पन'], [57, 'sattavan satavan sattawan सत्तावन'],
    [58, 'atthavan athavan atthawan अट्ठावन'], [59, 'unsath unasath unsaath उनसठ'],
    [60, 'saath saadh साठ'], [61, 'iksath ikasath iksaath इकसठ'], [62, 'baasath basath bayasath बासठ'], [63, 'tirsath tiresath tirsaath तिरसठ'],
    [64, 'chaunsath chausath chaunsaath चौंसठ'], [65, 'painsath pensath painsaath पैंसठ'], [66, 'chhiyasath chhiyaasath chhesath छियासठ'], [67, 'sadsath sarsath सड़सठ'],
    [68, 'adsath adasath अड़सठ'], [69, 'unhattar unahattar unhatar उनहत्तर'],
    [70, 'sattar sattarr सत्तर'], [71, 'ikhattar ikahattar इकहत्तर'], [72, 'bahattar bahatar बहत्तर'], [73, 'tihattar tehattar तिहत्तर'], [74, 'chauhattar chauhatar चौहत्तर'],
    [75, 'pachhattar pachattar pachhatar पचहत्तर'], [76, 'chhihattar chhiyattar छिहत्तर'], [77, 'satattar sathattar सतहत्तर'], [78, 'athattar athhattar अठहत्तर'], [79, 'unnasi unyasi unasi उन्यासी'],
    [80, 'assi अस्सी'], [81, 'ikyasi ikyaasi इक्यासी'], [82, 'bayasi byasi बयासी'], [83, 'tirasi tiraasi तिरासी'], [84, 'chaurasi chaurasee चौरासी'],
    [85, 'pachasi pachaasi पचासी'], [86, 'chhiyasi chhiyaasi छियासी'], [87, 'sattasi satasi सतासी'], [88, 'atthasi athasi अट्ठासी'], [89, 'nawasi navasi नवासी'],
    [90, 'nabbe nabbay nabbey नब्बे'], [91, 'ikyanve ikyanabbe इक्यानवे'], [92, 'baanve banve बानवे'], [93, 'tiranve tiranabbe तिरानवे'], [94, 'chauranve chauranabbe चौरानवे'],
    [95, 'pachanve pachanabbe पंचानवे पचानवे'], [96, 'chhiyanve chhiyaanve छियानवे'], [97, 'sattanve satanve सत्तानवे'], [98, 'atthanve athanve अट्ठानवे'], [99, 'ninyanve ninanve ninyanbe nanyanve निन्यानवे निन्यानबे निनानवे']
  ];
  HINDI_NUMBER_TABLE.forEach(function (row) { row[1].split(' ').forEach(function (w) { if (w && NUMBER_WORDS[w] === undefined) NUMBER_WORDS[w] = row[0]; }); });
  function nfcKeys(o) { Object.keys(o).forEach(function (k) { var n = k.normalize('NFC'), z = n.replace(/\u093c/g, ''); if (n !== k && o[n] === undefined) o[n] = o[k]; if (o[z] === undefined) o[z] = o[k]; }); }
  [NUMBER_WORDS, MULTIPLIERS, FRAC_WORDS, PREFIX_WORDS].forEach(nfcKeys);
  delete NUMBER_WORDS['chhah '];

  var MAX_RUPEES = 1000000; // Rs 10 lakh sanity ceiling for a kirana entry

  var DEVANAGARI_DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };

  // Valid Indian (1,20,000) or western (1,200,000) digit grouping loses its commas; anything else
  // ("1,2,00", "12,34") is split into separate numbers so the amount is reported as ambiguous.
  function groupedNumber(m) {
    if (m.indexOf(',') === -1) return m;
    return (/^\d{1,3}(,\d{3})+$/.test(m) || /^\d{1,2}(,\d{2})+,\d{3}$/.test(m)) ? m.replace(/,/g, '') : m.replace(/,/g, ' ');
  }
  // Candidate paise values when the raw text holds a malformed grouped number, else null.
  function malformedGrouping(raw) {
    var plain = String(raw || '').replace(/[०-९]/g, function (d) { return DEVANAGARI_DIGITS[d]; });
    var m = plain.match(/\d[\d,]*\d/g) || [], out = null;
    m.forEach(function (g) {
      if (g.indexOf(',') === -1 || groupedNumber(g) === g.replace(/,/g, '')) return;
      var vals = [];
      g.split(',').forEach(function (part) { var v = parseInt(part, 10) * 100; if (vals.indexOf(v) === -1) vals.push(v); });
      out = (out || []).concat(vals);
    });
    return out ? out.sort(function (x, y) { return x - y; }).filter(function (v, i, a2) { return a2.indexOf(v) === i; }) : null;
  }
  function normalize(text) {
    var s = String(text || '').normalize('NFC').replace(/[०-९]/g, function (d) { return DEVANAGARI_DIGITS[d]; });
    return s
      .toLowerCase()
      .replace(/\(\s*\+?[\d\s-]{6,}\)|(^|\s)\+?\d{10,}(?=\s|$)/g, ' ')   // phone numbers are never money or names
      .replace(/\d[\d,]*\d/g, groupedNumber)   // 1,200 / 1,20,000 -> one number; malformed grouping -> separate numbers
      .replace(/[\u20B9]/g, ' rs ')      // rupee sign
      .replace(/(^|[^a-z])(?:rs|inr|rupees?|rupaye|rupya|rupay|rupiya)\.?(?![a-z])/g, '$1 rs ')   // word-bounded: "Harsh"/"Mars" keep their letters
      .replace(/(^|\s)(रुपये|रुपए|रूपये)(?=\s|$)/g, '$1rs ')
      .replace(/(\d)(?=(?:kgs?|kilo|gms?|grams?|g|ml|ltrs?|litres?|liters?|l|pcs?|pkts?|packets?|dozen)(?:\s|$))/g, '$1 ') // "2kg" -> "2 kg"
      .replace(/(\d)(?=[\u0900-\u097F])/g, '$1 ')
      .replace(/[,;!?।]/g, ' ')
      .replace(/\.(?!\d)/g, ' ')       // keep decimal points, strip sentence dots
      .replace(/\s+/g, ' ')
      .trim();
  }

  function wordsOf(norm) {
    return norm.length ? norm.split(' ') : [];
  }

  // Returns { paise } or null. Handles digits ("120", "120.50") and a
  // documented small word vocabulary ("do sau", "paanch hazaar", "twenty").
  function extractAmount(tokens) {
    var digitIdx = -1, paise = null;
    for (var i = 0; i < tokens.length; i++) {
      var m = tokens[i].match(/^(\d{1,9})(?:\.(\d{1,2}))?$/);
      if (m) {
        var rupees = parseInt(m[1], 10);
        var paisePart = m[2] ? parseInt((m[2] + '0').slice(0, 2), 10) : 0;
        digitIdx = i;
        paise = rupees * 100 + paisePart;
        break;
      }
    }
    if (paise !== null) {
      return finalize(paise, digitIdx);
    }
    // Word numbers: accumulate with multipliers, e.g. "do sau pachaas".
    var total = 0, current = 0, found = false, lastIdx = -1;
    var fracSeen = false, multAfterFrac = false;
    for (var j = 0; j < tokens.length; j++) {
      var t = tokens[j];
      if (t === 'sawa' || t === '\u0938\u0935\u093e') { // sawa = next number + 0.25: sawa do sau = 225, sawa sau = 125
        var nxt = tokens[j + 1];
        if (nxt !== undefined && NUMBER_WORDS[nxt] !== undefined) { current += NUMBER_WORDS[nxt] + 0.25; j++; }
        else { current += 1.25; }
        found = true; lastIdx = j;
        if (current % 1 !== 0) fracSeen = true;
      }
      else if (NUMBER_WORDS[t] !== undefined) { current += NUMBER_WORDS[t]; found = true; lastIdx = j; if (NUMBER_WORDS[t] % 1 !== 0) fracSeen = true; }
      else if (MULTIPLIERS[t] !== undefined) {
        total += (current === 0 ? 1 : current) * MULTIPLIERS[t]; // close the chunk: "do hazaar paanch sau" = 2000 + 500
        if (fracSeen) multAfterFrac = true;
        current = 0;
        found = true; lastIdx = j;
      } else if (found) {
        total += current; current = 0;
        if (j > lastIdx + 1) break; // number phrase ended
      }
    }
    total += current;
    if (!found || total <= 0) return null;
    // A bare fractional word (dedh/dhai/sawa) with no unit (sau/hazaar) and no
    // explicit "rs/rupaye" is scale-ambiguous: ask instead of guessing paise.
    if (fracSeen && !multAfterFrac && tokens.indexOf('rs') === -1) return null;
    return finalize(total * 100, lastIdx);
  }

  function finalize(paise, idx) {
    if (paise <= 0 || paise > MAX_RUPEES * 100) return null;
    return { paise: paise, tokenIndex: idx };
  }


  // ---- units, dates, amount guards (shared by ledger parse and restock parse) ----
  var MEASURE_UNITS = {
    'g': 'g', 'gm': 'g', 'gms': 'g', 'gram': 'g', 'grams': 'g', 'ग्राम': 'g',
    'kg': 'kg', 'kgs': 'kg', 'kilo': 'kg', 'kilos': 'kg', 'kilogram': 'kg', 'किलो': 'kg',
    'ml': 'ml', 'एमएल': 'ml', 'मिलीलीटर': 'ml',
    'l': 'l', 'ltr': 'l', 'litre': 'l', 'litres': 'l', 'liter': 'l', 'liters': 'l', 'लीटर': 'l', 'लिटर': 'l'
  };
  var COUNT_UNITS = {
    'packet': 'packet', 'packets': 'packet', 'pkt': 'packet', 'pkts': 'packet', 'pack': 'packet', 'packs': 'packet',
    'पैकेट': 'packet', 'पैकेट्स': 'packet',
    'box': 'box', 'boxes': 'box', 'बॉक्स': 'box', 'dabba': 'dabba', 'dabbe': 'dabba', 'डिब्बा': 'dabba', 'डिब्बे': 'dabba',
    'pcs': 'piece', 'pc': 'piece', 'piece': 'piece', 'pieces': 'piece', 'पीस': 'piece',
    'bottle': 'bottle', 'bottles': 'bottle', 'botal': 'bottle', 'बोतल': 'bottle',
    'bori': 'bori', 'बोरी': 'bori', 'dozen': 'dozen', 'darjan': 'dozen', 'दर्जन': 'dozen',
    'carton': 'carton', 'कार्टन': 'carton', 'sachet': 'sachet', 'strip': 'strip'
  };
  var DATE_WORDS = ['kal', 'कल', 'parso', 'parson', 'परसों', 'परसो', 'narso'];

  var QTY_FRACTION_WORDS = ['aadha', 'adha', 'aadhi', 'आधा', 'आधी', 'sawa', 'सवा', 'paun', 'pauna', 'paune', 'पौन', 'पौने', 'saade', 'sade', 'saadhe', 'साढ़े', 'साड़े'];
  function isUnit(t) { return t !== undefined && (MEASURE_UNITS[t] !== undefined || COUNT_UNITS[t] !== undefined); }

  function validYMD(y, m, d) {
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function iso(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }
  function addDays(isoStr, n) {
    var d = new Date(isoStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  // Classify one lower-case token as a date. Returns null (not a date) or
  // { ok:true, iso } | { ok:false, reason, candidates }.
  function dateToken(t, todayISO) {
    var m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) return validYMD(+m[1], +m[2], +m[3]) ? { ok: true, iso: iso(+m[1], +m[2], +m[3]) } : { ok: false, reason: 'invalid_date', candidates: [] };
    m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/) || t.match(/^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})$/);
    if (m) {
      var a = +m[1], b = +m[2];
      var y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : (todayISO ? +todayISO.slice(0, 4) : null);
      var asDM = y !== null && a >= 1 && a <= 31 && b >= 1 && b <= 12 && validYMD(y, b, a);
      var asMD = y !== null && b >= 1 && b <= 31 && a >= 1 && a <= 12 && validYMD(y, a, b);
      if (y === null) { // no year known: judge on day/month ranges and month length (Feb 29 allowed)
        var ML = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        asDM = a >= 1 && b >= 1 && b <= 12 && a <= ML[b]; asMD = b >= 1 && a >= 1 && a <= 12 && b <= ML[a]; y = 0;
      }
      var cands = [];
      if (asDM) cands.push(y ? iso(y, b, a) : 'dd/mm');
      if (asMD && a !== b) cands.push(y ? iso(y, a, b) : 'mm/dd');
      if (!cands.length) return { ok: false, reason: 'invalid_date', candidates: [] };
      if (cands.length === 1) return y ? { ok: true, iso: cands[0] } : { ok: false, reason: 'ambiguous_date', candidates: cands, needsYear: true };
      return { ok: false, reason: 'ambiguous_date', candidates: cands };
    }
    return null;
  }

  // Returns the first date problem in a token list (ledger sentences), else null.
  // Fraction-like "1/2 kilo" is a quantity, not a date.
  function dateIssue(tokens) {
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (DATE_WORDS.indexOf(t) !== -1) return { idx: i, reason: 'ambiguous_date', candidates: [], detail: '"' + t + '" can mean yesterday or tomorrow. Say or pick the exact date.' };
      if (/\//.test(t) && !isUnit(tokens[i + 1])) {
        var d = dateToken(t, null);
        if (d && d.ok === false && !(d.needsYear && d.candidates.length === 1)) return { idx: i, reason: d.reason, candidates: d.candidates, detail: d.reason === 'invalid_date' ? 'That date does not exist.' : 'Date "' + t + '" could be day/month or month/day. Pick the exact date.' };
      }
    }
    return null;
  }

  function parseDate(text, todayISO) {
    var toks = wordsOf(String(text || '').replace(/[०-९]/g, function (d) { return DEVANAGARI_DIGITS[d]; }).toLowerCase().replace(/[,;!?।]/g, ' ').replace(/\s+/g, ' ').trim());
    var today = /^\d{4}-\d{2}-\d{2}$/.test(todayISO || '') && validYMD(+todayISO.slice(0, 4), +todayISO.slice(5, 7), +todayISO.slice(8, 10)) ? todayISO : null;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (DATE_WORDS.indexOf(t) !== -1) return { ok: false, reason: 'ambiguous_date', candidates: today ? [addDays(today, -(t === 'kal' || t === 'कल' ? 1 : 2)), addDays(today, t === 'kal' || t === 'कल' ? 1 : 2)] : [] };
      if (t === 'aaj' || t === 'आज' || t === 'today') return today ? { ok: true, iso: today } : { ok: false, reason: 'no_today', candidates: [] };
      if (t === 'tomorrow') return today ? { ok: true, iso: addDays(today, 1) } : { ok: false, reason: 'no_today', candidates: [] };
      if (t === 'yesterday') return today ? { ok: true, iso: addDays(today, -1) } : { ok: false, reason: 'no_today', candidates: [] };
      var d = dateToken(t, today);
      if (d) return d;
    }
    return { ok: false, reason: 'no_date', candidates: [] };
  }

  var MONTH_WORDS = ['jan', 'january', 'feb', 'february', 'mar', 'march', 'apr', 'april', 'may', 'jun', 'june', 'jul', 'july', 'aug', 'august', 'sep', 'sept', 'september', 'oct', 'october', 'nov', 'november', 'dec', 'december',
    'janwari', 'farwari', 'march', 'aprail', 'agast', 'sitambar', 'sitambar', 'aktubar', 'navambar', 'disambar'];
  var DATE_NOUNS = ['tarikh', 'tareekh', 'tarikhh', 'date', 'तारीख', 'तारिख', 'din', 'dinon', 'dino', 'दिन'];
  var WEEKDAY_WORDS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'somvar', 'somwar', 'mangalvar', 'mangalwar', 'budhvar', 'budhwar', 'guruvar', 'guruwar', 'brihaspativar', 'shukravar', 'shukrawar', 'shanivar', 'shaniwar', 'ravivar', 'raviwar', 'itwar', 'itwaar'];
  var PAY_METHOD_WORDS = ['upi', 'cash', 'gpay', 'paytm', 'phonepe', 'online', 'cheque', 'check', 'card', 'rokda', 'naqad', 'nakad', 'bank', 'neft', 'imps', 'hisab', 'hisaab'];
  var VERB_PREV = ['likh', 'likho', 'de', 'dena', 'udhaar', 'udhar', 'dijiye', 'kar', 'karo', 'diya', 'khata', 'mein', 'me'];
  var CONNECTORS = ['aur', 'और', 'and'];
  var ENGLISH_TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  var ENGLISH_ONES = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

  // Classifies one token as part of a spoken number phrase.
  function numClass(t) {
    if (t === undefined) return null;
    if (MULTIPLIERS[t] !== undefined) return { k: 'mult', v: MULTIPLIERS[t] };
    if (PREFIX_WORDS[t] !== undefined) return { k: 'prefix', v: PREFIX_WORDS[t] };
    if (FRAC_WORDS[t] !== undefined) return { k: 'frac', v: FRAC_WORDS[t] };
    if (NUMBER_WORDS[t] !== undefined) return NUMBER_WORDS[t] % 1 !== 0 ? { k: 'frac', v: NUMBER_WORDS[t] } : { k: 'small', v: NUMBER_WORDS[t] };
    return null;
  }

  // Strict grammar for a run of number words ("paanch sau pachaas", "dedh hazar", "saade teen sau").
  // Any shape that is not a well-formed amount ("sau sau", "paanch paanch", "hazar sau") is invalid, never summed.
  function evalRun(toks) {
    var total = 0, cur = null, last = Infinity, frac = false, hasMult = false, i, prevEnglishTens = false;
    for (i = 0; i < toks.length; i++) {
      var c = numClass(toks[i]);
      if (c.k === 'small') {
        if (cur !== null) {
          if (prevEnglishTens && ENGLISH_ONES.indexOf(toks[i]) !== -1 && c.v < 10) { cur += c.v; prevEnglishTens = false; continue; }
          return { invalid: true };
        }
        cur = c.v; prevEnglishTens = ENGLISH_TENS.indexOf(toks[i]) !== -1; continue;
      }
      prevEnglishTens = false;
      if (c.k === 'frac') { if (cur !== null) return { invalid: true }; cur = c.v; frac = true; continue; }
      if (c.k === 'prefix') {
        if (cur !== null) return { invalid: true };
        var nx = numClass(toks[i + 1]);
        if (nx && nx.k === 'small') { cur = nx.v + c.v; i++; frac = true; }
        else if (nx && nx.k === 'mult' && c.v !== 0.5) { cur = c.v > 0 ? 1 + c.v : 0.75; frac = true; }
        else if (c.v !== 0.5) { cur = c.v > 0 ? 1 + c.v : 0.75; frac = true; } // lone "sawa rupaye" = 1.25
        else return { invalid: true };
        continue;
      }
      // multiplier
      var chunk;
      if (cur === null) { if (i !== 0) return { invalid: true }; chunk = c.v; } else chunk = cur * c.v;
      if (!(c.v < last)) return { invalid: true };
      last = c.v; total += chunk; cur = null; hasMult = true;
    }
    if (cur !== null) total += cur;
    return { total: total, hasMult: hasMult, frac: frac && !hasMult, invalid: !(total > 0) };
  }

  // Picks the money amount. Numbers followed by a unit are quantities, not money
  // (unless next to "rs"). Several different candidate amounts are ambiguous.
  // ctx.nameIdx marks tokens that belong to a known customer name (never money).
  function pickAmount(origTokens, ctx) {
    var nameIdx = (ctx && ctx.nameIdx) || {};
    // "2 hazar" / "5 sau" / "1.5 lakh" become one amount at the multiplier's position; "50 paise" becomes 0.50.
    var tokens = origTokens.map(function (t, ix) { return nameIdx[ix] ? '\u0003' : t; }), merged = {};
    for (var c0 = 0; c0 < tokens.length - 1; c0++) {
      var dm = tokens[c0].match(/^(\d{1,9})(?:\.(\d{1,2}))?$/);
      if (!dm) continue;
      var nxt0 = tokens[c0 + 1], val = parseFloat(tokens[c0]);
      if(MULTIPLIERS[nxt0]!==undefined&&(MULTIPLIERS[tokens[c0+2]]!==undefined||NUMBER_WORDS[tokens[c0+2]]!==undefined))return {ambiguous:true,candidates:[]};
      if (MULTIPLIERS[nxt0] !== undefined) val = val * MULTIPLIERS[nxt0] * 100;
      else if (PAISE_WORDS.indexOf(nxt0) !== -1) { if (dm[2]) return { ambiguous: true, candidates: [Math.round(val * 100) / 100 * 1] }; }
      else continue;
      var pz = Math.round(val), isPaise = MULTIPLIERS[nxt0] === undefined;
      if (isPaise) pz = parseInt(dm[1], 10);
      var rup = Math.floor(pz / 100), rem = pz % 100;
      tokens[c0 + 1] = rup > 999999999 ? '9999999999' : rup + (rem ? '.' + (rem < 10 ? '0' + rem : rem) : '');
      tokens[c0] = '\u0001'; merged[c0 + 1] = true;
    }
    var masked = tokens.slice(), unitIdx = {}, nounIdx = {};
    // trailing verb "do" ("udhaar do", "likh do") is not the number two
    for (var v = 1; v < tokens.length; v++) {
      if (tokens[v] === 'do' && VERB_PREV.indexOf(tokens[v - 1]) !== -1 && MULTIPLIERS[tokens[v + 1]] === undefined && tokens[v + 1] !== 'rs' && !isUnit(tokens[v + 1])) { masked[v] = '\u0002'; }
    }
    // word quantities before a unit ("do kilo", "dedh kilo", "aadha kilo") are quantities, not money
    for (var u = 1; u < tokens.length; u++) {
      if (!isUnit(tokens[u]) || tokens[u - 1] === 'rs') continue;
      var w = u - 1;
      while (w >= 0 && (numClass(tokens[w]) !== null || QTY_FRACTION_WORDS.indexOf(tokens[w]) !== -1)) {
        masked[w] = '\u0001'; unitIdx[w] = true; unitIdx[u] = true; w--;
      }
    }
    function isFn(t) {
      return t === undefined || t === '' || t === '\u0001' || t === '\u0002' || t === '\u0003' || t === 'rs' || /^\d/.test(t) || FILLER.indexOf(t) !== -1 || SEG_FILLER.indexOf(t) !== -1 ||
        PHRASE_TOKENS[t] === true || CORRECTION_WORDS.indexOf(t) !== -1 || NEGATORS.indexOf(t) !== -1 || PAISE_WORDS.indexOf(t) !== -1 || PAY_METHOD_WORDS.indexOf(t) !== -1;
    }
    function isDateish(t) { return MONTH_WORDS.indexOf(t) !== -1 || DATE_NOUNS.indexOf(t) !== -1 || WEEKDAY_WORDS.indexOf(t) !== -1 || /^\d+(?:st|nd|rd|th)$/.test(t); }
    var digitCands = [], runCands = [], countRuns = [], invalid = false, i;
    for (i = 0; i < tokens.length; i++) {
      if (!/^(\d{1,9})(?:\.(\d{1,2}))?$/.test(masked[i])) continue;
      var pv0 = tokens[i - 1] === '\u0001' ? tokens[i - 2] : tokens[i - 1];
      var adj = pv0 === 'rs' || tokens[i + 1] === 'rs';
      if (!adj && isUnit(tokens[i + 1])) { masked[i] = '\u0001'; unitIdx[i] = true; unitIdx[i + 1] = true; continue; }
      if (!adj && !merged[i]) {
        // a number tied to a date ("12 november", "nov 15", "15 tarikh") or to an unknown noun ("2 tin", "5 din") is not money
        if (isDateish(tokens[i + 1]) || isDateish(tokens[i - 1])) { masked[i] = '\u0001'; continue; }
        if (!isFn(tokens[i + 1]) && STRONG_NEXT.indexOf(tokens[i + 2]) === -1) { masked[i] = '\u0001'; unitIdx[i] = true; nounIdx[i + 1] = true; unitIdx[i + 1] = true; continue; }
      }
      digitCands.push(i);
    }
    // word-number runs
    for (i = 0; i < masked.length; i++) {
      if (numClass(masked[i]) === null) continue;
      var st = i, run = [masked[i]];
      while (i + 1 < masked.length) {
        if (numClass(masked[i + 1]) !== null) { i++; run.push(masked[i]); }
        else if (CONNECTORS.indexOf(masked[i + 1]) !== -1 && numClass(masked[i + 2]) !== null && numClass(masked[i + 2]).k === 'small' && numClass(masked[i]) !== null) { run.push(masked[i + 2]); i += 2; }
        else break;
      }
      var en = i, ev = evalRun(run);
      var rsAdj = masked[st - 1] === 'rs' || masked[en + 1] === 'rs';
      var plainDigitNear = /^\d/.test(masked[st - 1] || '') || /^\d/.test(masked[en + 1] || '');
      var lone = run.length === 1 && (numClass(run[0]).k === 'prefix' || numClass(run[0]).k === 'frac');
      if (lone && !rsAdj && masked.indexOf('rs') === -1) continue; // bare "dedh"/"sawa": scale unknown, left as no amount
      if (ev.invalid || plainDigitNear) { invalid = true; continue; }
      if (ev.hasMult && numClass(run[0]).k === 'mult' && st > 0 && !isFn(masked[st - 1]) && ITEM_WORDS.indexOf(masked[st - 1]) === -1) { invalid = true; continue; } // unknown word before a bare scale word
      // anything unrecognised right after a scale word ("ek sau <unknown>") must refuse, never truncate
      if (ev.hasMult && masked[en + 1] !== undefined && !isFn(masked[en + 1]) && ITEM_WORDS.indexOf(masked[en + 1]) === -1 &&
          STRONG_NEXT.indexOf(masked[en + 2]) === -1 && POSSESSIVE.indexOf(masked[en + 2]) === -1) { invalid = true; continue; }
      var money;
      if (ev.hasMult) money = true;
      else if (ev.frac) { if (!rsAdj && masked.indexOf('rs') === -1) continue; money = true; }
      else money = rsAdj || (ev.total >= 11 && (isFn(masked[en + 1]) || STRONG_NEXT.indexOf(masked[en + 2]) !== -1));
      var paise = Math.round(ev.total * 100);
      if (Math.abs(ev.total * 100 - paise) > 1e-9) { invalid = true; continue; }
      if (money) runCands.push({ idx: en, paise: paise, start: st }); else countRuns.push({ idx: en, paise: paise });
    }
    var moneyIdx = {};
    digitCands.forEach(function (c) { moneyIdx[c] = true; });
    runCands.forEach(function (r) { for (var q = r.start; q <= r.idx; q++) moneyIdx[q] = true; });
    var vals = [];
    digitCands.forEach(function (c) { var v = Math.round(parseFloat(masked[c]) * 100); if (vals.indexOf(v) === -1) vals.push(v); });
    runCands.forEach(function (r) { if (vals.indexOf(r.paise) === -1) vals.push(r.paise); });
    if (invalid) return { ambiguous: true, candidates: vals.sort(function (a, b) { return a - b; }), unitIdx: unitIdx, nounIdx: nounIdx, moneyIdx: moneyIdx };
    if (vals.length > 1) return { ambiguous: true, candidates: vals.sort(function (a, b) { return a - b; }), unitIdx: unitIdx, nounIdx: nounIdx, moneyIdx: moneyIdx };
    if (!vals.length) {
      if (countRuns.length) return { ambiguous: true, candidates: [], unitIdx: unitIdx, nounIdx: nounIdx, moneyIdx: moneyIdx };
      return { amount: null, unitIdx: unitIdx, nounIdx: nounIdx, moneyIdx: moneyIdx };
    }
    // single value: digit candidate wins position, else the run's last word
    var amt;
    if (digitCands.length) amt = finalize(vals[0], digitCands[0]);
    else amt = finalize(vals[0], runCands[0].idx);
    if (digitCands.length && runCands.length) { /* same value in both forms */ }
    return { amount: amt, unitIdx: unitIdx, nounIdx: nounIdx, moneyIdx: moneyIdx };
  }

  function detectType(tokens) {
    var joined = ' ' + tokens.join(' ') + ' ';
    var credit = false, repay = false;
    CREDIT_WORDS.forEach(function (w) { if (joined.indexOf(' ' + w + ' ') !== -1) credit = true; });
    REPAY_WORDS.forEach(function (w) { if (joined.indexOf(' ' + w + ' ') !== -1) repay = true; });
    if (credit && repay) return 'conflict';
    if (credit) return 'credit';
    if (repay) return 'repayment';
    return null;
  }

  var FILLER = ['ya', 'या', 'or', 'ko', 'ne', 'se', 'ka', 'ki', 'ke', 'mein', 'me', 'hai', 'ho',
    'to', 'from', 'the', 'a', 'an', 'rs', 'diya', 'diye', 'liye', 'kiya',
    'kiye', 'gaya', 'gaye', 'tha', 'thi', 'please', 'entry', 'karo', 'do',
    'de', 'di', 'sawa', 'सवा',
    'को', 'ने', 'से', 'का', 'की', 'के', 'में', 'है', 'हैं', 'था', 'थी',
    'दिया', 'दिए', 'लिया', 'लिए', 'किया', 'किए', 'गया', 'गए', 'करो', 'एन्ट्री',
    'gave', 'me', 'us', 'i', 'we', 'maine', 'मैंने', 'humne', 'हमने', 'दिये', 'liya', 'saaman', 'saman', 'samaan', 'सामान'];

  function extractName(tokens, usedIdx) {
    var parts = [];
    for (var i = 0; i < tokens.length; i++) {
      if (i === usedIdx) continue;
      var t = tokens[i];
      if (!t) continue;
      if (FILLER.indexOf(t) !== -1) continue;
      if (NUMBER_WORDS[t] !== undefined || MULTIPLIERS[t] !== undefined) continue;
      if (/^\d/.test(t)) continue;
      if (CREDIT_WORDS.indexOf(t) !== -1 || REPAY_WORDS.indexOf(t) !== -1) continue;
      parts.push(t);
    }
    if (!parts.length) return null;
    return parts.join(' ');
  }

  // Money received is directional, independent of whether a debt already exists.
  // Do not treat a customer taking goods, or the owner giving money, as receipt.
  function resolveDirection(norm, type) {
    var customerGave=/(?:^| )[^ ]+(?: [^ ]+){0,3} (?:ne|ने) (?!.*(?:ko|को) )(?:.* )(?:diye|diya|दिए|दिये|दिया)(?: |$)/.test(norm)&&!/(?:^| )(?:maine|मैंने|humne|हमने)(?: |$)/.test(norm);
    var englishGave=/^(?!i |we )[^ ]+(?: [^ ]+){0,2} (?:gave|paid)(?: me| us)? /.test(norm)&&!/(?:^| )(?:to|को|ko)(?: |$)/.test(norm);
    var ownerGave=/^(?:i|we) gave |^(?:maine|मैंने|humne|हमने) .* (?:diye|diya|दिए|दिया)(?: |$)/.test(norm);
    // Only an explicit customer-owes-owner phrase supplies credit direction.
    // Omi is never rewritten here: it may be a real part of a name.
    var owesOwner=/^(?!i |we )[^ ]+(?: [^ ]+){0,3} owes? (?:me|us) /.test(norm);
    if (owesOwner) return type && type !== 'credit' ? 'conflict' : 'credit';
    if(customerGave||englishGave){if(type==='credit'||type==='conflict')return 'conflict';return 'repayment';}
    else if(ownerGave&&!type)return 'credit';
    return type;
  }

  // ---- customer resolution: names never absorb goods, quantities or fillers ----
  var ITEM_WORDS = ['chini', 'cheeni', 'sugar', 'atta', 'aata', 'flour', 'dal', 'daal', 'chawal', 'rice', 'tel', 'oil', 'doodh', 'dudh', 'milk',
    'namak', 'salt', 'chai', 'patti', 'tea', 'maggi', 'biscuit', 'biscuits', 'sabun', 'soap', 'ghee', 'maida', 'besan', 'suji', 'rava', 'poha', 'masala',
    'mirch', 'haldi', 'jeera', 'aloo', 'pyaaz', 'pyaz', 'onion', 'potato', 'tamatar', 'tomato', 'anda', 'eggs', 'egg', 'bread', 'paneer', 'butter', 'curd', 'dahi',
    'gud', 'jaggery', 'surf', 'detergent', 'shampoo', 'toothpaste', 'paste', 'agarbatti', 'matchbox', 'machis', 'cigarette', 'beedi', 'kirana', 'goods', 'items', 'item', 'ration', 'grocery',
    'चीनी', 'शक्कर', 'आटा', 'दाल', 'चावल', 'तेल', 'दूध', 'नमक', 'चाय', 'पत्ती', 'मैगी', 'बिस्कुट', 'साबुन', 'घी', 'मैदा', 'बेसन', 'सूजी', 'मसाला', 'मिर्च', 'हल्दी',
    'जीरा', 'आलू', 'प्याज', 'टमाटर', 'अंडा', 'अंडे', 'ब्रेड', 'पनीर', 'मक्खन', 'दही', 'गुड़', 'सर्फ', 'राशन', 'किराना'];
  var HONORIFICS = ['bhai', 'bhaiya', 'ji', 'sir', 'madam', 'didi', 'behen', 'bhabhi', 'uncle', 'aunty', 'mr', 'shri', 'shree', 'sri', 'भाई', 'भैया', 'जी', 'दीदी', 'भाभी'];
  var SEG_FILLER = ['paise', 'paisa', 'पैसे', 'पैसा', 'tak', 'till', 'until', 'upto', 'par', 'pe', 'पर', 'तक', 'khata', 'khate', 'खाता', 'खाते', 'back', 'for', 'of', 'by', 'on', 'took', 'taken', 'got', 'mila', 'mili', 'liya', 'diya', 'aur', 'and', 'और', 'bhi', 'wala', 'wale',
    'ka', 'ki', 'ke', 'ko', 'ne', 'se', 'mein', 'me', 'to', 'from', 'the', 'a', 'an', 'gave', 'us', 'i', 'we', 'please', 'likh', 'le', 'liya', 'lena', 'dena',
    'aaj', 'आज', 'abhi', 'today', 'bought', 'purchased', 'borrowed', 'owes', 'owe', 'pin', 'pincode', 'code', 'mobile', 'phone',
    'देना', 'देने', 'dene', 'mujhe', 'mujhko', 'मुझे', 'मुझको', 'हमें', 'हमको', 'humein', 'hamein', 'है', 'हैं', 'mera', 'meri', 'मेरा', 'मेरी'].concat(MONTH_WORDS, WEEKDAY_WORDS, PAY_METHOD_WORDS, DATE_NOUNS);
  var RELATION_WORDS = ['bete', 'beta', 'beti', 'bhai', 'bhaiya', 'wife', 'patni', 'biwi', 'papa', 'father', 'son', 'daughter', 'ladka', 'ladki', 'nokar', 'dost', 'friend', 'maalik', 'पत्नी', 'बेटे', 'बेटा', 'बेटी', 'भाई'];
  var STRONG_NEXT = ['ne', 'ko', 'se', 'ने', 'को', 'से'];
  var POSSESSIVE = ['ka', 'ki', 'ke', 'का', 'की', 'के', 'of'];
  var NEGATORS = ['nahi', 'nahin', 'no', 'not', 'नहीं', 'नही', 'galat', 'गलत'];
  var PHRASE_TOKENS = {};
  CREDIT_WORDS.concat(REPAY_WORDS).forEach(function (p) { p.split(' ').forEach(function (w) { PHRASE_TOKENS[w] = true; }); });

  // Known customers whose names contain number words ("Ek Nath", "Sunil Das") are matched
  // first, as whole names, so the number word is never read as money.
  function knownNumberNames(tokens, knownCustomers) {
    var idx = {}, spans = [];
    (Array.isArray(knownCustomers) ? knownCustomers : []).forEach(function (c) {
      var kt = wordsOf(normalize(c));
      if (!kt.length || !kt.some(function (w) { return numClass(w) !== null || QTY_FRACTION_WORDS.indexOf(w) !== -1; })) return;
      for (var a = 0; a + kt.length <= tokens.length; a++) {
        var okm = true; for (var b = 0; b < kt.length; b++) if (tokens[a + b] !== kt[b]) { okm = false; break; }
        if (okm && tokens[a - 1] !== 'rs' && tokens[a + kt.length] !== 'rs') spans.push({ from: a, to: a + kt.length });
      }
    });
    spans.filter(function (sp) { return !spans.some(function (o) { return o !== sp && o.from <= sp.from && o.to >= sp.to && (o.to - o.from) > (sp.to - sp.from); }); })
      .forEach(function (sp) { for (var q = sp.from; q < sp.to; q++) idx[q] = true; });
    return idx;
  }

  // Splits the sentence into runs of name-like words, then picks the customer.
  // Returns { name } | { none:true } | { ambiguous:true, candidates:[...] }.
  function resolveCustomer(tokens, pick, dIssue, knownCustomers, isCorrection, nameIdx) {
    var unitIdx = pick.unitIdx || {};
    nameIdx = nameIdx || {};
    function isSep(i) {
      var t = tokens[i];
      if (nameIdx[i]) return false;
      if (!t || unitIdx[i] || (dIssue && dIssue.idx === i)) return true;
      if (isUnit(t) || FILLER.indexOf(t) !== -1 || SEG_FILLER.indexOf(t) !== -1) return true;
      if (numClass(t) !== null || QTY_FRACTION_WORDS.indexOf(t) !== -1 || /^\d/.test(t)) return true;
      if (PHRASE_TOKENS[t]) return true;
      if (isCorrection && (CORRECTION_WORDS.indexOf(t) !== -1)) return true;
      return false;
    }
    var segs = [], cur = null, i;
    for (i = 0; i < tokens.length; i++) {
      if (isSep(i)) { cur = null; continue; }
      if (!cur) { cur = { toks: [], start: i }; segs.push(cur); }
      cur.toks.push(tokens[i]); cur.end = i;
    }
    segs.forEach(function (sg) {
      var nx = tokens[sg.end + 1], pv = tokens[sg.start - 1];
      sg.strong = STRONG_NEXT.indexOf(nx) !== -1 || pv === 'to' || pv === 'from';
      var p = sg.start - 1, viaPoss = false;
      while (p >= 0 && POSSESSIVE.indexOf(tokens[p]) !== -1) { p--; viaPoss = true; }
      var afterUnit = p >= 0 && unitIdx[p] && isUnit(tokens[p]);
      var afterAmount = viaPoss && p >= 0 && (tokens[p] === 'rs' || /^\d/.test(tokens[p]) || NUMBER_WORDS[tokens[p]] !== undefined || MULTIPLIERS[tokens[p]] !== undefined);
      var allItems = sg.toks.every(function (w) { return ITEM_WORDS.indexOf(w) !== -1; });
      sg.item = allItems || ((afterUnit || afterAmount) && !sg.strong);
      sg.negated = isCorrection && NEGATORS.indexOf(nx) !== -1;
    });
    for (var rs0 = 1; rs0 < segs.length; rs0++) {
      var rel = segs[rs0], prevSg = segs[rs0 - 1];
      if (rel.toks.every(function (w) { return RELATION_WORDS.indexOf(w) !== -1; }) && POSSESSIVE.indexOf(tokens[rel.start - 1]) !== -1 && prevSg.end === rel.start - 2 && !prevSg.item) {
        return { ambiguous: true, candidates: [prevSg.toks.join(' '), prevSg.toks.join(' ') + ' ' + tokens[rel.start - 1] + ' ' + rel.toks.join(' ')] };
      }
    }
    var pool = segs.filter(function (sg) { return !sg.item && !sg.negated; });
    var strongPool = pool.filter(function (sg) { return sg.strong; });
    if (strongPool.length) pool = strongPool;
    if (!pool.length) return { none: true };

    var known = (Array.isArray(knownCustomers) ? knownCustomers : []).map(function (c) { return { c: c, t: wordsOf(normalize(c)) }; }).filter(function (k) { return k.t.length; });
    var found = [];
    pool.forEach(function (sg) {
      var hits = [];
      known.forEach(function (k) {
        for (var a = 0; a + k.t.length <= sg.toks.length; a++) {
          var okm = true; for (var b = 0; b < k.t.length; b++) if (sg.toks[a + b] !== k.t[b]) { okm = false; break; }
          if (okm) { hits.push({ c: k.c, from: a, to: a + k.t.length }); break; }
        }
      });
      hits = hits.filter(function (h) { return !hits.some(function (o) { return o !== h && o.from <= h.from && o.to >= h.to && (o.to - o.from) > (h.to - h.from); }); });
      var cands = [];
      hits.forEach(function (h) { if (cands.indexOf(h.c) === -1) cands.push(h.c); });
      if (cands.length > 1) { found.push({ ambiguous: cands }); return; }
      if (cands.length === 1) {
        var covered = {}; hits.forEach(function (h) { for (var q = h.from; q < h.to; q++) covered[q] = true; });
        var rest = sg.toks.filter(function (w, ix) { return !covered[ix]; });
        if (rest.every(function (w) { return ITEM_WORDS.indexOf(w) !== -1 || HONORIFICS.indexOf(w) !== -1; })) { found.push({ name: cands[0] }); return; }
      }
      var typed = sg.toks.filter(function (w) { return ITEM_WORDS.indexOf(w) === -1; });
      if (!typed.length) return;
      var r = resolveName(typed.join(' '), knownCustomers);
      found.push(r.ambiguous ? { ambiguous: r.candidates } : { name: r.name });
    });
    if (!found.length) return { none: true };
    // a stray number word glued to the name ("ek nath ko", "sunil das ne") may be part of the name: ask
    var used = pick.moneyIdx || {}, strayAsk = null;
    function stray(j) { var t = tokens[j]; return t !== undefined && !nameIdx[j] && !used[j] && !unitIdx[j] && numClass(t) !== null && numClass(t).k === 'small'; }
    pool.forEach(function (sg) {
      if (sg.strong && stray(sg.start - 1)) strayAsk = { plain: sg.toks.join(' '), full: tokens[sg.start - 1] + ' ' + sg.toks.join(' ') };
      else if (stray(sg.end + 1) && STRONG_NEXT.indexOf(tokens[sg.end + 2]) !== -1) strayAsk = { plain: sg.toks.join(' '), full: sg.toks.join(' ') + ' ' + tokens[sg.end + 1] };
    });
    if (strayAsk) return { ambiguous: true, candidates: [strayAsk.plain, strayAsk.full] };
    var names = [];
    found.forEach(function (f) {
      if (f.ambiguous) f.ambiguous.forEach(function (c) { if (names.indexOf(c) === -1) names.push(c); });
      else if (names.indexOf(f.name) === -1) names.push(f.name);
    });
    if (names.length > 1 || found[0].ambiguous) return { ambiguous: true, candidates: names };
    return { name: names[0] };
  }

  // Main entry. Returns:
  // { ok: true, intent: { customer, paise, type, note } }
  // { ok: false, reason, detail }  -> caller must ask for clarification
  // Name tokens with money/quantity/date words masked out so they never leak into the name.
  function nameTokensOf(tokens, pick, dIssue) {
    var nt = tokens.slice();
    Object.keys(pick.unitIdx || {}).forEach(function (k) { nt[+k] = ''; });
    if (dIssue) nt[dIssue.idx] = '';
    return nt;
  }

  // Resolves a typed name against known customers. Exact (case-insensitive) match wins;
  // two or more customers sharing the typed name as a first-word prefix are ambiguous.
  function resolveName(name, knownCustomers) {
    if (!Array.isArray(knownCustomers) || !knownCustomers.length) return { name: name };
    var exact = knownCustomers.filter(function (c) { return String(c).toLowerCase() === name; });
    if (exact.length) return { name: exact[0] };
    var close = knownCustomers.filter(function (c) {
      var l = String(c).toLowerCase();
      return l.indexOf(name + ' ') === 0 || name.indexOf(l + ' ') === 0;
    });
    if (close.length >= 2) return { ambiguous: true, candidates: close };
    return { name: name };
  }

  // Main entry. Returns:
  // { ok: true, intent: { customer, paise, type, note } }
  // { ok: false, reason, detail, candidates? }  -> caller must ask for clarification
  // Refuse unsupported money notation before tokenization can drop its meaning.
  function unsafeMoney(raw) {
    var t=String(raw||'').toLowerCase().replace(/[०-९]/g,function(d){return DEVANAGARI_DIGITS[d];});
    if (/\d+\.\d{3,}|\d\.\.+\d/.test(t)) return true;
    if (/\bpercent\b|%/.test(t)) return true;
    if (/(?:^|[^a-z])(?:usd|eur|gbp|aud|cad|dollars?|euros?|pounds?|cents?)(?:[^a-z]|$)|[$€£]/.test(t)) return true;
    if (/\d\s*(?:k|m|bn|cr)(?:\s|$)/.test(t)) return true;
    if (/(^|[\s(])\.\d/.test(t)) return true;                                   // ".5 lakh": leading-dot decimals are not read
    if (/(^|[\s(])[-\u2212\u2013]\s*\d|\bminus\b|\d\s+[-\u2212\u2013](?:\s|$)/.test(t)) return true; // negative / signed amounts
    if (/\d\s*[x\u00d7*](?=\s|\d|$)|(^|\s)[x\u00d7*]\s*\d|(?:^|[^a-z])(?:into|per|double|triple|times|guna|gunaa)(?:[^a-z]|$)/.test(t)) return true; // products / rates: never read one number
    if (/\d\s*(?:mil|mn|mln)(?![a-z])(?!\s+(?:gaye|gaya|gayi|gae|gai))/.test(t)) return true;
    var cue = /\u20b9|(?:^|[^a-z])(?:rs|inr|rupees?|rupaye|rupya|rupiya|rupay)(?:[^a-z]|$)|रुपय|रूपय/.test(t);
    if (!cue && /(^|\s)(?:0?[1-9]|[12]\d|3[01])\.(?:0[1-9]|1[0-2])(?=\s|$)(?!\s+(?:hazar|hazaar|lakh|sau|thousand|kg|kilo))/.test(t)) return true; // 10.11 may be a date
    if (!cue && /(^|[^\d,.\-\/])\d{6}(?![\d,]|\.\d)/.test(t)) return true;   // bare 6-digit: PIN code, not money
    if (!cue && /(^|\s)20(?:2[4-9]|3[0-5])(?=\s|$)/.test(t)) return true;        // bare year-like number
    return false;
  }
  // "paid 500 to Ramesh", "Ramesh ko 500 wapas diye": the owner paying out looks like a receipt in
  // weak wording. Without a clear payer marker (ne/se/from/by) or a strong receipt word, ask.
  var STRONG_RECEIPT = ['jama', 'जमा', 'received', 'vasooli', 'वसूली', 'mile', 'mila', 'mil', 'chukaya', 'चुकाया', 'repayment'];
  // "Ramesh ne udhaar chukaya 500", "Ramesh ka udhaar 500 jama": "udhaar" names the debt being paid.
  var DEBT_WORDS = ['udhaar', 'udhar', 'उधार', 'baaki', 'baki', 'बाकी'];
  var PAID_VERBS = ['chukaya', 'chuka', 'chukaye', 'चुकाया', 'चुकाए', 'चुका', 'jama', 'जमा', 'lauta', 'lautaye', 'लौटाए', 'लौटा', 'vasool', 'वसूल', 'wapas', 'वापस', 'aaya', 'aaye', 'आए'];
  function settledCredit(norm, tokens) {
    if (/(?:^| )(?:ko|को|to)(?: |$)/.test(norm)) return false;
    if (!/(?:^| )(?:ne|ने|se|से|ka|ke|ki|का|के|की)(?: |$)/.test(norm)) return false;
    var credits = tokens.filter(function (t) { return CREDIT_WORDS.indexOf(t) !== -1 || ['diya', 'diye', 'दिया', 'दिए'].indexOf(t) !== -1; });
    if (!credits.length || credits.some(function (t) { return DEBT_WORDS.indexOf(t) === -1; })) return false;
    var m = -1; tokens.forEach(function (t, ix) { if (m === -1 && ['ne', 'ने', 'se', 'से', 'ka', 'ke', 'ki', 'का', 'के', 'की'].indexOf(t) !== -1) m = ix; });
    if (m === -1 || tokens.some(function (t, ix) { return credits.indexOf(t) !== -1 && ix < m; })) return false; // "Udhaar Ramesh ne ..." stays a conflict
    return tokens.some(function (t) { return PAID_VERBS.indexOf(t) !== -1; });
  }
  function outgoingPayment(norm, tokens, type) {
    var msg = 'Is this money you received from the customer, or money you paid out? Say jama (received) or udhaar (given).';
    var payer = /(?:^| )(?:ne|ने|se|से|from|by)(?: |$)/.test(norm);
    var recipient = /(?:^| )(?:ko|को|to)(?: |$)/.test(norm);
    var strong = tokens.some(function (t) { return STRONG_RECEIPT.indexOf(t) !== -1; });
    if (/(?:^| )(?:dena|dene|देना|देने)(?: )(?:baaki|baki|bakaya|bacha|hai|hain|है|हैं|बाकी)(?: |$)/.test(norm)) return 'Does the shop owe this customer? Say jama (received) or udhaar (given) clearly.';
    if (type === 'repayment' && recipient && !payer && !strong) return msg;
    if (!type && /(?:^| )gave(?: |$)/.test(norm) && /(?:^| )back(?: |$)/.test(norm)) return msg;
    return null;
  }
  // A transaction is only recorded from words that say it HAPPENED. Two tiers, wherever the word sits in the sentence:
  //  1. NEGATION / CONDITION / "not yet" ("नहीं दिए", "nahi diye", "didn't pay", "agar", "if", "abhi tak"): always refused.
  //  2. FUTURE / WISH ("dega", "देंगे", "will pay", "chahiye", "agle hafte"): refused, EXCEPT one clause-level case: goods or credit were already GIVEN in a completed
  //     clause and only the PAYMENT is deferred in a separate clause ("सामान अभी दिया है, पैसे बाद में मिलेंगे", "samaan le gaya, paise agle hafte dega"). That is a completed
  //     credit, not an uncompleted transaction. It is accepted only as a credit: the future part must be a third-person payment deferral (no "I will pay", no wishes),
  //     the completed part must name goods/credit AND a past give/take verb, carry no future word, no ने/ne role marker and no first-person subject, and the amount must be in the
  //     completed part. Anything else (future-only, "Ravi ne 100 diye, baaki kal dega", "paise baad mein dunga", reversals) is still refused.
  // Refusing here covers the local parse AND stops the optional AI assist (not an assist reason); no direction choice or model answer can override it.
  // Lexical, so it guards the common phrasings, not every way of saying it.
  var NEG_COND_WORDS = ['nahi', 'nahin', 'nahee', 'nhi', 'nai', 'नहीं', 'नही', 'नहिं', 'नहि', 'न', 'ना', 'na', 'mat', 'मत', 'never', 'not', 'didnt', 'dint', 'doesnt', 'dont', 'wont', 'hasnt', 'havent', 'havnt', 'cant', 'cannot', 'without', 'bina', 'बिना', 'kabhi', 'कभी',
    'agar', 'अगर', 'yadi', 'यदि', 'if', 'jab', 'जब', 'jabtak', 'जबतक', 'unless', 'warna', 'वरना', 'otherwise', 'yet', 'still'];
  var FUTURE_WORDS = ['parso', 'parson', 'परसों', 'tomorrow', 'later', 'next', 'agle', 'अगले', 'baad', 'बाद', 'will', 'shall', 'would', 'should', 'could', 'might', 'maybe', 'shayad', 'शायद',
    'dega', 'degi', 'denge', 'dunga', 'dungi', 'दूंगा', 'दूँगा', 'दूंगी', 'दूँगी', 'देगा', 'देगी', 'देंगे', 'lega', 'legi', 'lenge', 'लेगा', 'लेगी', 'लेंगे', 'karunga', 'karungi', 'karega', 'karegi', 'करूंगा', 'करूँगा', 'करेगा', 'करेगी',
    'milega', 'milenge', 'मिलेगा', 'मिलेंगे', 'chahiye', 'चाहिए', 'chahta', 'chahti', 'चाहता', 'चाहती', 'promise', 'vaada', 'वादा'];
  var NOT_DONE_PHRASES = /(?:^| )(?:abhi tak|अभी तक|ab tak|अब तक|na hi|ना ही)(?: |$)/;
  var THIRD_PAY = ['dega', 'degi', 'देगा', 'देगी', 'milega', 'milenge', 'मिलेगा', 'मिलेंगे'];
  var TIME_DEFER = ['agle', 'अगले', 'next', 'baad', 'बाद', 'later', 'tomorrow', 'parso', 'parson', 'परसों'];
  var PAYMENT_WORDS = ['paise', 'paisa', 'पैसे', 'पैसा', 'payment', 'bhugtan', 'भुगतान', 'rakam', 'रकम', 'raqam'];
  var FIRST_PERSON_WORDS = ['main', 'mai', 'मैं', 'मैंने', 'मैने', 'hum', 'हम', 'humne', 'हमने', 'mujhe', 'mujhko', 'मुझे', 'मुझको', 'hamein', 'humein', 'हमें', 'हमको', 'mera', 'meri', 'mere', 'मेरा', 'मेरी', 'मेरे'];
  var GOODS_WORDS = ['samaan', 'saman', 'सामान', 'maal', 'माल', 'goods', 'item', 'items', 'cheez', 'चीज़', 'चीज', 'ration', 'राशन', 'kirana', 'किराना', 'udhaar', 'udhar', 'उधार', 'credit', 'udhari', 'उधारी'];
  var DONE_VERBS = ['diya', 'diye', 'dia', 'दिया', 'दिए', 'दिये', 'liya', 'liye', 'लिया', 'लिए', 'gaya', 'gayi', 'gaye', 'गया', 'गई', 'गए', 'given', 'gave', 'took', 'taken'];
  function toksOf(piece) { return wordsOf(normalize(piece).replace(/['’`´]/g, '')); }
  function hasAny(toks, list) { return toks.some(function (t) { return list.indexOf(t) !== -1; }); }
  // 'ok' (nothing to worry about) | 'not_completed' | 'deferred_credit' (completed credit with the payment deferred; only a credit may be recorded)
  function completionState(raw) {
    var norm = normalize(raw), g = norm.replace(/['’`´]/g, ''), toks = wordsOf(g);
    if (hasAny(toks, NEG_COND_WORDS) || NOT_DONE_PHRASES.test(g)) return 'not_completed';
    if (!hasAny(toks, FUTURE_WORDS)) return 'ok';
    // split into comma/semicolon/danda clauses, then split a clause at a payment word that opens its future part
    var done = [], future = [];
    String(raw).split(/[,;।\n]+|\s(?:lekin|magar|but|jabki|लेकिन|मगर)\s/i).forEach(function (piece) {
      var pt = toksOf(piece);
      if (!pt.length) return;
      var firstFuture = -1;
      for (var i = 0; i < pt.length; i++) if (FUTURE_WORDS.indexOf(pt[i]) !== -1) { firstFuture = i; break; }
      if (firstFuture < 0) { done.push(pt); return; }
      var cut = -1;
      for (var j = 0; j <= firstFuture; j++) if (PAYMENT_WORDS.indexOf(pt[j]) !== -1) { cut = j; break; }
      if (cut < 0) { future.push(pt); return; }
      if (cut > 0) done.push(pt.slice(0, cut));
      future.push(pt.slice(cut));
    });
    if (!future.length || !done.length) return 'not_completed';
    var d = [].concat.apply([], done);
    var doneOk = !hasAny(d, FUTURE_WORDS) && !hasAny(d, ['ne', 'ने']) && !hasAny(d, FIRST_PERSON_WORDS) && hasAny(d, GOODS_WORDS) && hasAny(d, DONE_VERBS) && d.some(function (t) { return /\d/.test(t); });
    if (!doneOk) return 'not_completed';
    var futureOk = future.every(function (f) {
      return hasAny(f, PAYMENT_WORDS) && hasAny(f, THIRD_PAY) && !hasAny(f, FIRST_PERSON_WORDS) && f.filter(function (t) { return FUTURE_WORDS.indexOf(t) !== -1; }).every(function (t) { return THIRD_PAY.indexOf(t) !== -1 || TIME_DEFER.indexOf(t) !== -1; }) && !f.some(function (t) { return /\d/.test(t); });
    });
    return futureOk ? 'deferred_credit' : 'not_completed';
  }
  var NOT_DONE_DETAIL = 'This sounds like something that did not happen, will happen later, or depends on a condition. Nothing is recorded. Say it as a completed credit given or money received.';
  // opts.direction ('credit' | 'repayment') is an EXPLICIT owner choice made after an ambiguous_direction refusal. It only supplies the
  // missing type; the customer, amount, date and every other guard are still enforced, and callers without it get the refusal as before.
  function parse(input, knownCustomers, opts) {
    var forced = opts && (opts.direction === 'credit' || opts.direction === 'repayment') ? opts.direction : null;
    var raw = String(input || '').trim();
    if(unsafeMoney(raw))return {ok:false,reason:'ambiguous_amount',detail:'Use an explicit rupee amount with at most two decimal places. Currency or scale is unclear.'};
    if (!raw) return { ok: false, reason: 'empty', detail: 'Nothing to parse.' };
    var norm = normalize(raw);
    var tokens = wordsOf(norm);
    var completion = completionState(raw);
    if (completion === 'not_completed') return { ok: false, reason: 'not_completed', detail: NOT_DONE_DETAIL };

    var nameIdx = knownNumberNames(tokens, knownCustomers);
    var pick = pickAmount(tokens, { nameIdx: nameIdx });
    var amount = pick.amount;
    if (!forced && /\b(?:owe|owes|owed|owing)\b/.test(norm) && (!/^(?!i |we )[^ ]+(?: [^ ]+){0,3} owes? (?:me|us) /.test(norm) || /\b(?:not|never|no|dont|doesnt|don.t|doesn.t)\b/.test(norm))) return {ok:false,reason:'ambiguous_direction',detail:'Who owes whom is unclear. Enter the customer, amount and credit or money received explicitly.'};
    var type = forced || resolveDirection(norm, detectType(tokens));
    if (type === 'conflict') type = settledCredit(norm, tokens) ? 'repayment' : type;
    var dirIssue = forced ? null : outgoingPayment(norm, tokens, type);
    if (dirIssue) return { ok: false, reason: 'ambiguous_direction', detail: dirIssue, candidates: ['credit', 'repayment'] };

    if (completion === 'deferred_credit' && type && type !== 'credit') return { ok: false, reason: 'not_completed', detail: NOT_DONE_DETAIL }; // goods given now + payment later is a credit, never a repayment
    if (type === 'conflict') {
      return { ok: false, reason: 'conflicting_type', detail: 'Sentence has both credit and repayment words.' };
    }
    if (!type) {
      return { ok: false, reason: 'no_type', detail: 'Say whether this is udhaar (credit) or jama (repayment).' };
    }
    var badGroup = malformedGrouping(raw);
    if (badGroup) {
      return { ok: false, reason: 'ambiguous_amount', detail: 'Amount with commas is unclear. Say it as 1,200 or 1,20,000.', candidates: badGroup };
    }
    if (pick.ambiguous) {
      return { ok: false, reason: 'ambiguous_amount', detail: 'More than one amount heard. Say only the money amount.', candidates: pick.candidates };
    }
    if (!amount) {
      return { ok: false, reason: 'no_amount', detail: 'Amount missing, not a number, zero, negative or above the Rs 10 lakh limit.' };
    }
    var dIssue = dateIssue(tokens);
    var res = resolveCustomer(tokens, pick, dIssue, knownCustomers, false, nameIdx);
    if (res.none) {
      return { ok: false, reason: 'no_customer', detail: 'Customer name missing.' };
    }
    if (dIssue) return { ok: false, reason: dIssue.reason, detail: dIssue.detail, candidates: dIssue.candidates };
    if (res.ambiguous) return { ok: false, reason: 'ambiguous_name', detail: 'Customer name is unclear or matches more than one customer. Pick one.', candidates: res.candidates };
    return {
      ok: true,
      intent: { customer: res.name, paise: amount.paise, type: type, note: raw }
    };
  }

  // Owner correction of an already parsed (unsaved) ledger intent. Only fields the owner
  // names change. A correction with no type word keeps the original direction.
  var CORRECTION_WORDS = ['nahi', 'nahin', 'nahi,', 'no', 'not', 'galat', 'sahi', 'matlab', 'actually', 'sorry', 'correction', 'change', 'karo', 'kar', 'do', 'naam', 'name', 'amount', 'raqam', 'rakam', 'wrong', 'oops',
    'नहीं', 'नही', 'गलत', 'सही', 'मतलब', 'नाम', 'रकम', 'बदलो', 'बदल'];
  function applyCorrection(intent, correction, knownCustomers) {
    if (!intent || typeof intent !== 'object' || Array.isArray(intent) || typeof intent.customer !== 'string' || !intent.customer.trim() ||
        !Number.isSafeInteger(intent.paise) || intent.paise <= 0 || (intent.type !== 'credit' && intent.type !== 'repayment')) return { ok: false, reason: 'no_intent', detail: 'Nothing to correct.' };
    var out = {}; Object.keys(intent).forEach(function (k) { out[k] = intent[k]; });
    var changed = [], previous = {};
    function set(k, v) { if (out[k] !== v) { previous[k] = out[k]; out[k] = v; changed.push(k); } }
    var fix = correction;
    if (typeof correction === 'string') {
      if(unsafeMoney(correction))return {ok:false,reason:'ambiguous_amount',detail:'Use an explicit rupee amount with at most two decimal places. Currency or scale is unclear.'};
      var norm = normalize(correction);
      var tokens = wordsOf(norm);
      if (!tokens.length) return { ok: false, reason: 'empty', detail: 'Nothing to parse.' };
      fix = {};
      var type = resolveDirection(norm, detectType(tokens));
      if (type === 'conflict') return { ok: false, reason: 'conflicting_type', detail: 'Correction has both credit and repayment words.' };
      if (type) fix.type = type;
      var cNameIdx = knownNumberNames(tokens, knownCustomers);
      var pick = pickAmount(tokens, { nameIdx: cNameIdx });
      var badGroup = malformedGrouping(correction);
      if (badGroup) return { ok: false, reason: 'ambiguous_amount', detail: 'Amount with commas is unclear. Say it as 1,200 or 1,20,000.', candidates: badGroup };
      if (pick.ambiguous) return { ok: false, reason: 'ambiguous_amount', detail: 'More than one amount heard in the correction.', candidates: pick.candidates };
      var dIssue = dateIssue(tokens);
      if (dIssue) return { ok: false, reason: dIssue.reason, detail: dIssue.detail, candidates: dIssue.candidates };
      var skip = tokens.map(function (t) { return CORRECTION_WORDS.indexOf(t) !== -1 ? '' : t; });
      if (pick.amount) fix.paise = pick.amount.paise;
      else if (tokens.some(function (t, ti) { return !cNameIdx[ti] && (/^\d/.test(t) || NUMBER_WORDS[t] !== undefined || MULTIPLIERS[t] !== undefined); }) && !tokens.some(function (t, i) { return !!pick.unitIdx[i]; })) {
        return { ok: false, reason: 'no_amount', detail: 'Corrected amount is unclear, zero, negative or above the limit.' };
      }
      var rc = resolveCustomer(tokens, pick, null, knownCustomers, true, cNameIdx);
      if (rc.ambiguous) return { ok: false, reason: 'ambiguous_name', detail: 'Customer name is unclear or matches more than one customer. Pick one.', candidates: rc.candidates };
      if (rc.name) fix.customer = rc.name;
    }
    if (!fix || typeof fix !== 'object') return { ok: false, reason: 'nothing_to_correct', detail: 'Say what to change: amount, name or type.' };
    if (fix.customer !== undefined) {
      if (typeof fix.customer !== 'string') return { ok: false, reason: 'no_customer', detail: 'Customer name missing.' };
      var cn = fix.customer.trim();
      if (!cn || ['__proto__', 'constructor', 'prototype'].indexOf(cn) !== -1) return { ok: false, reason: 'no_customer', detail: 'Customer name missing.' };
      var low = cn.toLowerCase();
      var rn = resolveName(low, knownCustomers);
      if (rn.ambiguous) return { ok: false, reason: 'ambiguous_name', detail: 'More than one customer matches this name. Pick one.', candidates: rn.candidates };
      // Typed object corrections keep the owner's casing unless a known customer matches.
      set('customer', typeof correction === 'string' || rn.name !== low ? rn.name : cn);
    }
    if (fix.paise !== undefined) {
      var pv = fix.paise;
      if (!Number.isSafeInteger(pv) || pv <= 0 || pv > MAX_RUPEES * 100) return { ok: false, reason: 'no_amount', detail: 'Corrected amount is unclear, zero, negative or above the limit.' };
      set('paise', pv);
    }
    if (fix.type !== undefined) {
      if (fix.type !== 'credit' && fix.type !== 'repayment') return { ok: false, reason: 'no_type', detail: 'Say whether this is udhaar (credit) or jama (repayment).' };
      set('type', fix.type);
    }
    if (!changed.length) return { ok: false, reason: 'nothing_to_correct', detail: 'Say what to change: amount, name or type.' };
    return { ok: true, intent: out, changed: changed, previous: previous };
  }


  // ---------------- restock / brand extraction ----------------
  var BUILTIN_BRANDS = {
    'lux':'Lux','लक्स':'Lux','लक्स्':'Lux',
    'parle g': 'Parle-G', 'पारले जी': 'Parle-G', 'tata': 'Tata', 'टाटा': 'Tata', 'amul': 'Amul', 'अमूल': 'Amul',
    'aashirvaad': 'Aashirvaad', 'ashirvad': 'Aashirvaad', 'आशीर्वाद': 'Aashirvaad', 'maggi': 'Maggi', 'मैगी': 'Maggi',
    'surf excel': 'Surf Excel', 'सर्फ एक्सेल': 'Surf Excel', 'britannia': 'Britannia', 'ब्रिटानिया': 'Britannia',
    'nestle': 'Nestle', 'नेस्ले': 'Nestle', 'fortune': 'Fortune', 'colgate': 'Colgate', 'dettol': 'Dettol',
    'patanjali': 'Patanjali', 'पतंजलि': 'Patanjali', 'dabur': 'Dabur', 'haldiram': 'Haldiram', 'mother dairy': 'Mother Dairy', 'saffola': 'Saffola'
  };
  var BRAND_MARKERS = ['brand', 'ब्रांड', 'company', 'कंपनी', 'कम्पनी'];
  var CUSTOMER_WORDS = ['customer', 'customers', 'log', 'logon', 'logo', 'grahak', 'grahakon', 'people', 'लोग', 'लोगों', 'ग्राहक', 'ग्राहकों'];
  var RESTOCK_CUES = ['mangwao', 'mangwana', 'mangwa', 'mangao', 'mangana', 'mangvao', 'order', 'restock', 'refill', 'chahiye', 'chahie', 'lana', 'lao', 'laana', 'lena', 'khatam', 'khatm', 'bhejo', 'send', 'buy', 'need', 'needed', 'required', 'maanga', 'manga', 'maange', 'requested',
    'मंगवाओ', 'मंगवाना', 'मंगवा', 'मंगाओ', 'मंगाना', 'ऑर्डर', 'चाहिए', 'लाना', 'लाओ', 'लेना', 'खत्म', 'भेजो', 'मांगा', 'माँगा'];
  var RESTOCK_FILLER = RESTOCK_CUES.concat(['ka', 'ki', 'ke', 'ko', 'se', 'mein', 'me', 'hai', 'hain', 'ho', 'ne', 'par', 'aur', 'and', 'the', 'a', 'an', 'of', 'for', 'to', 'from', 'please', 'plz', 'pls', 'gaya', 'gayi', 'gaye', 'out', 'stock', 'do', 'de', 'dena', 'x', 'saaman', 'saman', 'samaan', 'more', 'liye', 'tha', 'thi', 'aaj', 'abhi',
    'का', 'की', 'के', 'को', 'से', 'में', 'है', 'हैं', 'ने', 'और', 'गया', 'गई', 'गए', 'दो', 'दे', 'सामान', 'आज', 'अभी', 'हो']);

  function lc(t) { return String(t === undefined ? '' : t).toLowerCase(); }
  function brandKey(t) { return lc(t).replace(/-/g, ' ').replace(/\s+/g, ' ').trim(); }

  function normRestock(text) {
    return String(text || '').replace(/[०-९]/g, function (d) { return DEVANAGARI_DIGITS[d]; })
      .replace(/[,;!?।()"]/g, ' ')
      .replace(/(\d)\s*[x×*]\s*(?=\d)/gi, '$1 x ')
      .replace(/(\d)(?=(?:kgs?|gms?|grams?|g|ml|ltrs?|litres?|liters?|l|pcs?|pkts?|packets?|boxes|box|dozen)(?:\s|$))/gi, '$1 ')
      .replace(/(\d)(?=[ऀ-ॿ])/g, '$1 ')
      .replace(/\.(?!\d)/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  // Number phrase at tokens[i]: digits, "1/2", or a Hindi/English number word phrase.
  function numAt(tokens, i) {
    var t = lc(tokens[i]);
    if (/^\d+(?:\.\d+)?$/.test(t)) return { v: parseFloat(t), n: 1 };
    var f = t.match(/^(\d+)\/(\d+)$/);
    if (f && +f[2] > 0 && !isUnitFree(tokens, i)) return { v: +f[1] / +f[2], n: 1 };
    if (t === 'aadha' || t === 'adha' || t === 'aadhi' || t === 'आधा' || t === 'आधी') return { v: 0.5, n: 1 };
    if ((t === 'sawa' || t === 'सवा') && (MEASURE_UNITS[lc(tokens[i + 1])] !== undefined || COUNT_UNITS[lc(tokens[i + 1])] !== undefined)) return { v: 1.25, n: 1 };
    var total = 0, cur = 0, found = false, j = i;
    for (; j < tokens.length; j++) {
      var w = lc(tokens[j]);
      if (NUMBER_WORDS[w] !== undefined) { cur += NUMBER_WORDS[w]; found = true; }
      else if (MULTIPLIERS[w] !== undefined && found) { total += (cur === 0 ? 1 : cur) * MULTIPLIERS[w]; cur = 0; }
      else break;
    }
    if (!found) return null;
    return { v: total + cur, n: j - i, word: true };
  }
  function isUnitFree() { return false; }

  function fmtNum(v) { return String(Math.round(v * 1000) / 1000); }
  function packTextOf(p) { return p ? fmtNum(p.size) + (p.unit || '') : ''; }
  function qtyTextOf(q) { return q ? fmtNum(q.count) + (q.unit ? ' ' + q.unit : '') : ''; }

  function explicitPack(v) {
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v === 'object') return { size: Number(v.size), unit: v.unit ? (MEASURE_UNITS[lc(v.unit)] || lc(v.unit)) : null, text: v.text };
    var m = String(v).trim().match(/^(\d+(?:\.\d+)?)\s*([^\d\s]+)$/);
    if (m && MEASURE_UNITS[lc(m[2])]) return { size: parseFloat(m[1]), unit: MEASURE_UNITS[lc(m[2])] };
    return { size: null, unit: null, text: String(v).trim() };
  }
  function explicitQty(v) {
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v === 'object') return { count: Number(v.count), unit: v.unit ? (COUNT_UNITS[lc(v.unit)] || MEASURE_UNITS[lc(v.unit)] || lc(v.unit)) : null, text: v.text };
    var m = String(v).trim().match(/^(\d+(?:\.\d+)?)\s*([^\d\s]*)$/);
    if (m) { var u = lc(m[2]); return { count: parseFloat(m[1]), unit: u ? (COUNT_UNITS[u] || MEASURE_UNITS[u] || u) : null }; }
    return { count: null, unit: null, text: String(v).trim() };
  }

  function parseRestock(input, opts) {
    opts = opts || {};
    var ex = opts.explicit || {};
    var raw = String(input || '').trim();
    if (!raw) return { ok: false, reason: 'empty', detail: 'Nothing to parse.' };
    var tokens = wordsOf(normRestock(raw));
    var used = tokens.map(function () { return false; });
    var packs = [], quants = [], bares = [], reqs = [];
    var cue = false, cues = [];

    for (var i = 0; i < tokens.length; i++) {
      var l = lc(tokens[i]);
      if (RESTOCK_CUES.indexOf(l) !== -1) {
        cue = true;
        var cn = (/^(khatam|khatm|खत्म)$/.test(l)) ? 'stockout' : (/^(maanga|manga|maange|requested|मांगा|माँगा)$/.test(l) ? 'request' : 'order');
        if (cues.indexOf(cn) === -1) cues.push(cn);
      }
      if ((l === 'out' && lc(tokens[i + 1]) === 'of' && lc(tokens[i + 2]) === 'stock') || (l === 'stock' && lc(tokens[i + 1]) === 'out') || l === 'outofstock') {
        cue = true; if (cues.indexOf('stockout') === -1) cues.push('stockout');
      }
      var nm = numAt(tokens, i);
      if (!nm) continue;
      var j = i + nm.n, nx = lc(tokens[j]);
      if (nm.word && !(isUnit(nx) || CUSTOMER_WORDS.indexOf(nx) !== -1 || nx === 'x') && (nm.n === 1 && (l === 'do' || l === 'de' || l === 'दो'))) continue; // verb "do/de do", not a number
      var span = nm.n, rec = { v: nm.v, idx: i };
      if (CUSTOMER_WORDS.indexOf(nx) !== -1) {
        span++; if (lc(tokens[i + span]) === 'ne' || tokens[i + span] === 'ने') span++;
        reqs.push(rec);
      } else if (MEASURE_UNITS[nx] !== undefined) { span++; rec.unit = MEASURE_UNITS[nx]; packs.push(rec); }
      else if (COUNT_UNITS[nx] !== undefined) { span++; rec.unit = COUNT_UNITS[nx]; quants.push(rec); }
      else if (nx === 'x') { span++; rec.unit = null; quants.push(rec); }
      else bares.push(rec);
      for (var k = i; k < i + span; k++) used[k] = true;
      i += span - 1;
    }
    if (opts.requireRestockCue !== false && !cue && !packs.length && !quants.length && !bares.length && !reqs.length) {
      return { ok: false, reason: 'not_restock', detail: 'No restock request recognised.' };
    }

    var review = [], warnings = [], inferred = [];
    function flag(fields, reason, detail, options) { review.push({ fields: fields, reason: reason, detail: detail, options: options || [] }); }
    function distinct(list, keyf) { var seen = {}, out = []; list.forEach(function (r) { var k = keyf(r); if (!seen[k]) { seen[k] = 1; out.push(r); } }); return out; }

    var pack = null, quantity = null, requestCount = null;

    // request count (how many customers asked) is never a pack size or a stock quantity
    var rd = distinct(reqs, function (r) { return r.v; });
    if (rd.length > 1) flag(['requestCount'], 'ambiguous_request_count', 'More than one request count heard.', rd.map(function (r) { return r.v; }));
    else if (rd.length === 1) {
      if (!Number.isSafeInteger(rd[0].v) || rd[0].v < 1) flag(['requestCount'], 'ambiguous_request_count', 'Request count must be a whole number of 1 or more.', [rd[0].v]);
      else requestCount = rd[0].v;
    }

    // pack size (grams/ml per pack)
    var pd = distinct(packs, function (r) { return r.v + r.unit; });
    if (pd.length > 1) flag(['pack'], 'ambiguous_pack', 'More than one pack size heard.', pd.map(function (r) { return { size: r.v, unit: r.unit }; }));
    else if (pd.length === 1) {
      if (!(pd[0].v > 0)) flag(['pack'], 'ambiguous_pack', 'Pack size must be above zero.', []);
      else pack = { size: pd[0].v, unit: pd[0].unit };
    }

    // quantity (how many packs / pieces)
    var qd = distinct(quants, function (r) { return r.v + '|' + r.unit; });
    var otherBares = bares.slice();
    function checkCount(r, unit) {
      if (r.v === 0) { flag(['quantity'], 'zero_quantity', 'Quantity is zero. Say how many.', []); return null; }
      if (unit !== 'dozen' && Math.floor(r.v) !== r.v) { flag(['quantity'], 'fractional_count', 'A count of ' + unit + ' must be a whole number.', [{ count: r.v, unit: unit }]); return null; }
      if (r.v > 100) {
        flag(['quantity', 'pack'], 'implausible_quantity', r.v + (unit ? ' ' + unit : '') + ' looks too large to be a count. Is it a count, or a pack size (grams/ml)?',
          [{ field: 'quantity', value: { count: r.v, unit: unit } }, { field: 'pack', value: { size: r.v, unit: null } }]);
        return null;
      }
      return { count: r.v, unit: unit };
    }
    if (qd.length > 1) flag(['quantity'], 'ambiguous_quantity', 'More than one quantity heard.', qd.map(function (r) { return { count: r.v, unit: r.unit }; }));
    else if (qd.length === 1) {
      quantity = checkCount(qd[0], qd[0].unit);
      var extra = distinct(otherBares, function (r) { return r.v; });
      if (extra.length && quantity) flag(['quantity', 'pack'], 'ambiguous_number', 'Extra number ' + extra[0].v + ' is unexplained. Is it a pack size or a count?', extra.map(function (r) { return r.v; }));
    } else {
      var bd = distinct(otherBares, function (r) { return r.v; });
      if (bd.length > 1) flag(['quantity', 'pack'], 'ambiguous_number', 'More than one bare number heard. Say units (packet, kg, g).', bd.map(function (r) { return r.v; }));
      else if (bd.length === 1) {
        if (bd[0].v > 100 || Math.floor(bd[0].v) !== bd[0].v || bd[0].v === 0) {
          flag(['quantity', 'pack'], 'ambiguous_number', bd[0].v + ' has no unit and is not a plausible count. Say packet, kg, g or ml.', [{ field: 'quantity', value: { count: bd[0].v, unit: null } }, { field: 'pack', value: { size: bd[0].v, unit: null } }]);
        } else quantity = { count: bd[0].v, unit: null };
      }
    }
    // measure with no count: pack for a branded packaged item (decided below), else loose quantity
    var measureOnly = pack && !quantity && !quants.length && !bares.length && !review.some(function (r) { return r.fields.indexOf('quantity') !== -1; });

    // ---- item / brand from remaining words ----
    var left = [];
    tokens.forEach(function (t, idx) { if (!used[idx] && RESTOCK_FILLER.indexOf(lc(t)) === -1 && CUSTOMER_WORDS.indexOf(lc(t)) === -1) left.push({ t: t, idx: idx }); });
    var known = {}; Object.keys(BUILTIN_BRANDS).forEach(function (k) { known[k] = BUILTIN_BRANDS[k]; });
    (opts.knownBrands || []).forEach(function (b) { if (b) known[brandKey(b)] = String(b).trim(); });
    function adjacent(a, b) { return left[b].idx === left[a].idx + 1; }
    var brandIdx = {}, brand = '', brandHits = [];
    for (var s = 0; s < left.length; s++) {
      for (var len = 3; len >= 1; len--) {
        if (s + len > left.length) continue;
        var ok = true; for (var q = s; q < s + len - 1; q++) if (!adjacent(q, q + 1)) ok = false;
        if (!ok) continue;
        var key = brandKey(left.slice(s, s + len).map(function (x) { return x.t; }).join(' '));
        if (known[key]) { brandHits.push({ name: known[key], from: s, len: len }); s += len - 1; break; }
      }
    }
    var markerPos = -1;
    for (var m = 0; m < left.length; m++) if (BRAND_MARKERS.indexOf(lc(left[m].t)) !== -1) { markerPos = m; break; }
    var markerBrand = null, markerSkip = [];
    if (markerPos !== -1) {
      markerSkip.push(markerPos);
      var b0 = markerPos - 1, run = 0;
      while (b0 - run >= 0 && adjacent(b0 - run, b0 - run + 1) && BRAND_MARKERS.indexOf(lc(left[b0 - run].t)) === -1) run++;
      var a0 = markerPos + 1, runA = 0;
      while (a0 + runA < left.length && (runA === 0 ? adjacent(markerPos, a0) : adjacent(a0 + runA - 1, a0 + runA))) runA++;
      var hitNear = brandHits.filter(function (h) { return (h.from + h.len === markerPos) || h.from === markerPos + 1; })[0];
      if (hitNear) markerBrand = { name: hitNear.name, idxs: range(hitNear.from, hitNear.len) };
      else if (run === 1) markerBrand = { name: left[b0].t, idxs: [b0] };
      else if (run === 0 && runA === 1) markerBrand = { name: left[a0].t, idxs: [a0] };
      else if (run === 0 && runA === 0) flag(['brand'], 'brand_unclear', 'The word "brand" was said but no brand name is next to it.', []);
      else {
        var side = run >= 1 ? 'before' : 'after';
        var seq = side === 'before' ? left.slice(markerPos - run, markerPos) : left.slice(markerPos + 1, markerPos + 1 + runA);
        var opts2 = [];
        for (var ln = 1; ln <= Math.min(2, seq.length); ln++) {
          var bs = side === 'before' ? seq.slice(seq.length - ln) : seq.slice(0, ln);
          var rest = seq.filter(function (x) { return bs.indexOf(x) === -1; });
          opts2.push({ brand: bs.map(function (x) { return x.t; }).join(' '), item: rest.map(function (x) { return x.t; }).join(' ') });
        }
        flag(['brand', 'item'], 'brand_item_boundary', 'Cannot tell where the brand name ends and the item begins.', opts2);
      }
    }
    function range(a, n) { var o = []; for (var z = 0; z < n; z++) o.push(a + z); return o; }
    var brandTokenIdx = {};
    if (markerBrand) { brand = markerBrand.name; markerBrand.idxs.forEach(function (x) { brandTokenIdx[x] = true; }); }
    var knownNames = distinct(brandHits, function (h) { return h.name; });
    if (markerBrand && brandHits.length) {
      var other = brandHits.filter(function (h) { return h.name !== markerBrand.name; });
      if (other.length) flag(['brand'], 'ambiguous_brand', 'More than one brand heard.', [markerBrand.name].concat(distinct(other, function (h) { return h.name; }).map(function (h) { return h.name; })));
    }
    if (!markerBrand && markerPos === -1 || (!markerBrand && !review.some(function (r) { return r.reason === 'brand_item_boundary' || r.reason === 'brand_unclear'; }))) {
      if (knownNames.length > 1) flag(['brand'], 'ambiguous_brand', 'More than one brand heard.', knownNames.map(function (h) { return h.name; }));
      else if (knownNames.length === 1) { brand = knownNames[0].name; brandHits.forEach(function (h) { if (h.name === brand) range(h.from, h.len).forEach(function (x) { brandTokenIdx[x] = true; }); }); }
    }
    var itemParts = [];
    left.forEach(function (x, ix) { if (markerSkip.indexOf(ix) !== -1 || brandTokenIdx[ix]) return; itemParts.push(x.t); });
    var item = itemParts.join(' ');
    // two item groups split by "aur"/"and" ("biscuits khatam aur atta khatam") are never merged into one item
    var itemGroups = [], lastItemIdx = -1;
    left.forEach(function (x, ix) {
      if (markerSkip.indexOf(ix) !== -1 || brandTokenIdx[ix]) return;
      var split = lastItemIdx !== -1 && tokens.slice(lastItemIdx + 1, x.idx).some(function (w) { return ['aur', 'and', 'और'].indexOf(lc(w)) !== -1; });
      if (!itemGroups.length || split) itemGroups.push([]);
      itemGroups[itemGroups.length - 1].push(x.t); lastItemIdx = x.idx;
    });
    if (itemGroups.length > 1) {
      flag(['item'], 'multiple_items', 'More than one item heard. Say one item at a time.', itemGroups.map(function (g) { return g.join(' '); }));
      item = '';
    }
    var boundary = review.some(function (r) { return r.reason === 'brand_item_boundary'; });
    if (boundary) item = '';

    if (measureOnly) {
      if (brand) inferred.push('pack'); else { quantity = { count: pack.size, unit: pack.unit }; pack = null; inferred.push('quantity'); }
    }

    // ---- explicit owner fields always win ----
    var xi = typeof ex.item === 'string' ? ex.item.trim() : '';
    var xb = typeof ex.brand === 'string' ? ex.brand.trim() : '';
    var xp = explicitPack(ex.pack), xq = explicitQty(ex.quantity);
    var explicitFields = [];
    function differs(a, b) { return JSON.stringify(a).toLowerCase() !== JSON.stringify(b).toLowerCase(); }
    if (xi) { explicitFields.push('item'); if (item && lc(item) !== lc(xi)) warnings.push({ field: 'item', explicit: xi, heard: item }); item = xi; }
    if (xb) { explicitFields.push('brand'); if (brand && lc(brand) !== lc(xb)) warnings.push({ field: 'brand', explicit: xb, heard: brand }); brand = xb; }
    var packText = packTextOf(pack), quantityText = qtyTextOf(quantity);
    if (xp) { explicitFields.push('pack'); var xpt = xp.size ? packTextOf(xp) : xp.text; if (packText && lc(packText) !== lc(xpt)) warnings.push({ field: 'pack', explicit: xpt, heard: packText }); pack = xp.size ? { size: xp.size, unit: xp.unit } : null; packText = xpt; }
    if (xq) { explicitFields.push('quantity'); var xqt = xq.count !== null && xq.count !== undefined && !isNaN(xq.count) ? qtyTextOf(xq) : xq.text; if (quantityText && lc(quantityText) !== lc(xqt)) warnings.push({ field: 'quantity', explicit: xqt, heard: quantityText }); quantity = (xq.count !== null && !isNaN(xq.count)) ? { count: xq.count, unit: xq.unit } : null; quantityText = xqt; }
    if (xp || xq) inferred = inferred.filter(function (f) { return f !== 'pack' && f !== 'quantity'; });
    if (explicitFields.length) review = review.filter(function (r) { return !r.fields.some(function (f) { return explicitFields.indexOf(f) !== -1; }); });
    if (!item && !brand && explicitFields.indexOf('item') === -1 && !review.some(function (r) { return r.fields.indexOf('item') !== -1; })) flag(['item'], 'item_missing', 'Which item? Item name not heard.', []);

    var intent = { kind: 'restock', item: item, brand: brand, pack: pack, packText: packText, quantity: quantity, quantityText: quantityText, requestCount: requestCount, cues: cues, inferred: inferred, note: raw };
    if (review.length) return { ok: false, reason: 'needs_review', detail: review[0].detail, intent: intent, review: review, warnings: warnings };
    return { ok: true, intent: intent, review: [], warnings: warnings };
  }

  function formatRupees(paise) {
    var sign = paise < 0 ? '-' : '';
    var abs = Math.abs(paise);
    var rupees = Math.floor(abs / 100);
    var rem = abs % 100;
    var s = String(rupees);
    // Indian digit grouping: last 3, then pairs.
    var out = s.length > 3 ? s.slice(-3) : s;
    var rest = s.slice(0, -3);
    while (rest.length > 2) { out = rest.slice(-2) + ',' + out; rest = rest.slice(0, -2); }
    if (rest.length) out = rest + ',' + out;
    return sign + '\u20B9' + out + (rem ? '.' + (rem < 10 ? '0' + rem : rem) : '');
  }

  return {
    completionState: completionState,
    parse: parse,
    completionState: completionState,
    parseRestock: parseRestock,
    parseDate: parseDate,
    applyCorrection: applyCorrection,
    formatRupees: formatRupees,
    MAX_RUPEES: MAX_RUPEES,
    _internals: { normalize: normalize, extractAmount: extractAmount, detectType: detectType, extractName: extractName }
  };
});
