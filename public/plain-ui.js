// Plain-language headings and helper text for the Stock, Reminders, Photos and Account screens (Hindi/English). Static elements only; the wording keeps every safety fact
// (nothing is ordered or sent, nobody else is contacted, photos stay on this device, check before saving, sign-in is needed for the account). Nothing here changes data.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var T = {
    'en-IN': {
      'hist-title': 'Recent entries',
      'stock-brief': 'Review the details, then confirm. Nothing is saved before you confirm.', 'stock-help-summary': 'Help: what you can say',
      'pr-brief': 'Reminders show only while the app is open. Nobody is messaged.', 'pr-help-summary': 'Help: how payment reminders work', 'rem-help-summary': 'Help: how my reminders work',
      'photo-brief': 'Choose a photo of a printed label and read it. Check the words before anything is saved.', 'photo-help-summary': 'Help and sample photos',
      'stock-title': 'Stock: what to buy and what customers ask for', 'brand-title': 'Brands customers ask for most', 'restock-list-title': 'Items to buy',
      'bulk-order-title': 'Draft a request to one supplier',
      'bulk-order-help': 'Pick items above, check the quantities and type one supplier name. This only prepares text you can edit. Nothing is ordered, paid or sent.',
      'pr-title': 'Remind me to collect money',
      'pr-help': 'Pick a customer account (khata), a due date and an amount. Reminders for one account cannot add up to more than that customer owes you. When you record money received, the earliest reminder shrinks by itself. Cancelling a reminder never changes a balance.',
      'pr-caveat': 'These reminders show only inside this app while it is open. No notification, message or SMS is sent to you or your customer.',
      'rem-title': 'My own reminders', 'rem-help': 'Pick a date and save a reminder for yourself. It shows while the app is open. Nobody else is contacted, and nothing is ordered or sent.',
      'push-title': 'Phone alerts when the app is closed (test)', 'push-help': 'Optional test: one alert on this phone at the time you choose, even when the app is closed. Nobody else is contacted. Not yet checked on a real phone. On iPhone, add the app to the Home Screen first.',
      'photo-title': 'Read a product photo', 'photo-help': 'Reads the printed English or Hindi words on a label, not how a product looks. The first use downloads language files. Photos stay on this device. Blurry or handwritten text can fail, so check what it read before saving.',
      'photo-samples-title': 'Try a sample photo', 'photo-samples-help': 'Download a made-up sample and choose it as your photo. These are only examples, not proof that every product will read correctly.',
      'acct-summary': 'Online account and backup', 'acct-title': 'Your shop account', 'acct-help': 'Sign in to keep your shop records in your own online account. Records already on this device are backed up separately and are never silently put into the account. Opening your account brings back that account\'s records; a new shop starts empty.'
    },
    'hi-IN': {
      'hist-title': 'हाल की एंट्रियां',
      'stock-brief': 'जानकारी जांचें, फिर पुष्टि करें। पुष्टि से पहले कुछ सेव नहीं होता।', 'stock-help-summary': 'मदद: क्या बोल सकते हैं',
      'pr-brief': 'रिमाइंडर सिर्फ ऐप खुला होने पर दिखते हैं। किसी को संदेश नहीं जाता।', 'pr-help-summary': 'मदद: भुगतान रिमाइंडर कैसे काम करते हैं', 'rem-help-summary': 'मदद: मेरे रिमाइंडर कैसे काम करते हैं',
      'photo-brief': 'छपे हुए लेबल की फोटो चुनें और पढ़ें। कुछ भी सेव होने से पहले पढ़े हुए शब्द जांचें।', 'photo-help-summary': 'मदद और नमूना फोटो',
      'stock-title': 'स्टॉक: क्या मंगाना है और ग्राहक क्या मांगते हैं', 'brand-title': 'ग्राहक सबसे ज़्यादा कौन से ब्रांड मांगते हैं', 'restock-list-title': 'मंगाने वाले सामान',
      'bulk-order-title': 'एक सप्लायर के लिए मसौदा बनाएं',
      'bulk-order-help': 'ऊपर से सामान चुनें, मात्रा जांचें और एक सप्लायर का नाम लिखें। इससे सिर्फ बदलने लायक लिखा हुआ मसौदा बनता है। कुछ ऑर्डर, भुगतान या भेजा नहीं जाता।',
      'pr-title': 'पैसे वसूलने की याद दिलाएं',
      'pr-help': 'ग्राहक का खाता, देय तारीख और रकम चुनें। एक खाते के रिमाइंडर मिलाकर उतने से ज़्यादा नहीं हो सकते जितना ग्राहक से लेना है। पैसे मिलने की एंट्री करने पर सबसे पहले वाला रिमाइंडर अपने आप घट जाता है। रिमाइंडर रद्द करने से कोई बैलेंस नहीं बदलता।',
      'pr-caveat': 'ये रिमाइंडर सिर्फ इसी ऐप में, ऐप खुला होने पर दिखते हैं। आपको या ग्राहक को कोई नोटिफिकेशन, संदेश या SMS नहीं भेजा जाता।',
      'rem-title': 'मेरे अपने रिमाइंडर', 'rem-help': 'तारीख चुनकर अपने लिए रिमाइंडर सेव करें। ऐप खुला हो तब यह दिखता है। किसी और से संपर्क नहीं होता, और कुछ ऑर्डर या भेजा नहीं जाता।',
      'push-title': 'ऐप बंद होने पर फोन अलर्ट (टेस्ट)', 'push-help': 'वैकल्पिक टेस्ट: आपकी चुनी हुई घड़ी पर इस फोन में एक अलर्ट, ऐप बंद हो तब भी। किसी और से संपर्क नहीं होता। असली फोन पर अभी जांचा नहीं गया है। iPhone पर पहले ऐप को Home Screen में जोड़ें।',
      'photo-title': 'प्रोडक्ट की फोटो पढ़ें', 'photo-help': 'यह लेबल पर छपे हिंदी या अंग्रेज़ी शब्द पढ़ता है, प्रोडक्ट कैसा दिखता है यह नहीं। पहली बार भाषा फाइलें डाउनलोड होती हैं। फोटो इसी डिवाइस पर रहती हैं। धुंधला या हाथ का लिखा पढ़ने में फेल हो सकता है, इसलिए सेव करने से पहले पढ़ा हुआ जांच लें।',
      'photo-samples-title': 'नमूना फोटो आज़माएं', 'photo-samples-help': 'बनाया हुआ नमूना डाउनलोड करें और उसे अपनी फोटो के रूप में चुनें। ये सिर्फ उदाहरण हैं, इसका सबूत नहीं कि हर प्रोडक्ट सही पढ़ा जाएगा।',
      'acct-summary': 'ऑनलाइन खाता और बैकअप', 'acct-title': 'आपका दुकान खाता', 'acct-help': 'अपने रिकॉर्ड अपने ऑनलाइन खाते में रखने के लिए साइन इन करें। इस डिवाइस के पुराने रिकॉर्ड अलग से बैकअप होते हैं और चुपचाप खाते में नहीं डाले जाते। खाता खोलने पर उसी खाते के रिकॉर्ड लौटते हैं; नई दुकान खाली से शुरू होती है।'
    }
  };
  function apply() {
    var l = $('lang') && $('lang').value === 'en-IN' ? 'en-IN' : 'hi-IN', t = T[l];
    Object.keys(t).forEach(function (id) { var e = $(id); if (e && e.textContent !== t[id]) e.textContent = t[id]; });
  }
  // run after the other language modules have written their text (they register earlier), and again after anything that re-renders
  function later() { apply(); setTimeout(apply, 0); }
  $('lang').addEventListener('change', later);
  ['bolkhata-language-render', 'bolkhata-updated', 'bolkhata-account-loaded'].forEach(function (n) { document.addEventListener(n, later); });
  later();
})();
