// Settings screen texts (Hindi/English) and the nav label. Settings holds everything optional or technical (extra understanding opt-in and its limits,
// voice choice, how dictation works, demo/privacy notes) so the working screens stay short. Nothing here changes data; it only sets words.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var T = {
    'en-IN': {
      about: 'About and open-source notices', aboutLink: 'About, privacy and open-source notices', aboutHelp: 'BolKhata is built with open-source software that is shared under its own licenses. The license texts and the source for the speech and photo-reading parts are linked here.', licensesLead: 'Open-source components: ',
      nav: 'Settings', title: 'Settings', voice: 'Voice for answers', dictation: 'Speaking your entries', demo: 'Demo and privacy',
      dictationHelp: 'To speak an entry, use the Speak button on the screen, or the microphone key on your phone keyboard, or a dictation tool such as Wispr Flow. The Speak button uses your browser\'s own speech recognition, which may send your voice to the browser maker. Whatever is heard appears in the box; check it before you press Save.',
      demoHelp: 'This is a fictional demo shop: please do not enter real customer details. Records stay in this browser unless you sign in to a demo account. Nothing is ordered, no message is sent to anyone, and supplier names shown here are made-up examples.'
    },
    'hi-IN': {
      about: 'परिचय और ओपन-सोर्स सूचनाएं', aboutLink: 'परिचय, निजता और ओपन-सोर्स सूचनाएं', aboutHelp: 'BolKhata ओपन-सोर्स सॉफ़्टवेयर से बना है, जो अपने-अपने लाइसेंस के तहत साझा होता है। बोलने और फोटो पढ़ने वाले हिस्सों के लाइसेंस और सोर्स के लिंक यहां हैं।', licensesLead: 'ओपन-सोर्स हिस्से: ',
      nav: 'सेटिंग्स', title: 'सेटिंग्स', voice: 'जवाब की आवाज़', dictation: 'बोलकर एंट्री करना', demo: 'डेमो और निजता',
      dictationHelp: 'एंट्री बोलने के लिए स्क्रीन का "बोलें" बटन, फोन कीबोर्ड की माइक कुंजी, या Wispr Flow जैसा डिक्टेशन टूल इस्तेमाल करें। "बोलें" बटन आपके ब्राउज़र की अपनी आवाज़-पहचान इस्तेमाल करता है, जो आपकी आवाज़ ब्राउज़र बनाने वाली कंपनी को भेज सकता है। जो सुनाई दे वह बॉक्स में आता है; सेव दबाने से पहले उसे जांच लें।',
      demoHelp: 'यह एक काल्पनिक डेमो दुकान है: कृपया असली ग्राहकों की जानकारी न डालें। साइन इन किए बिना रिकॉर्ड इसी ब्राउज़र में रहते हैं। कुछ भी ऑर्डर नहीं होता, किसी को संदेश नहीं जाता, और यहां दिखे सप्लायर नाम बनाए हुए उदाहरण हैं।'
    }
  };
  var compact=document.createElement('button');compact.type='button';compact.id='demo-details-link';compact.style.cssText='font-size:12px;background:none;color:inherit;text-decoration:underline;padding:4px;border:0';compact.addEventListener('click',function(){document.querySelector('nav [data-screen="settings"]').click();});document.querySelector('header').appendChild(compact);
  function compactUI(){var hi=$('lang').value==='hi-IN';document.querySelectorAll('nav [data-screen="settings"]').forEach(function(b){b.hidden=true;});$('ai-chip').hidden=true;$('ai-chip').style.display='none';if(judgeMode()){['ai-optin-title','ai-optin-status','ai-optin-more','ai-optin-points'].forEach(function(id){$(id).style.display='none';});$('ai-optin').closest('label').style.display='none';var info=$('judge-direct-details');if(!info){info=document.createElement('p');info.id='judge-direct-details';$('judge-box').appendChild(info);}info.textContent=hi?'सीधे लेन-देन खुलता है। सेव करें, स्टॉक नोट जांचें या जवाब पाएं दबाने पर ही गेस्ट सेशन शुरू होता है। सिर्फ मौजूदा नोट या सवाल Gemini को जाता है, सेव रिकॉर्ड कभी नहीं। आखिरी सेव से पहले जांचें और पुष्टि करें।':'Opens directly on Transactions. A guest session starts only when you press Save, Check stock note or Get answer. Only the current note or question goes to Gemini, never saved records. Review and confirm before final Save.';}$('demo-storage-note').hidden=true;if($('about-footer'))$('about-footer').hidden=true;compact.textContent=hi?'डेमो जानकारी / नियंत्रण':'Demo details / controls';}
  function render() {
    var l = $('lang') && $('lang').value === 'en-IN' ? 'en-IN' : 'hi-IN', t = T[l];
    var nav = document.querySelector('nav [data-screen="settings"]'); if (nav) nav.textContent = t.nav;
    [['about-title', t.about], ['about-help', t.aboutHelp], ['about-link', t.aboutLink], ['settings-title', t.title], ['voice-settings-title', t.voice], ['dictation-title', t.dictation], ['demo-title', t.demo], ['dictation-help', t.dictationHelp], ['demo-help', judgeMode() ? JDEMO[l] : t.demoHelp]].forEach(function (p) { var e = $(p[0]); if (e) e.textContent = p[1]; });
  }
  // Judge mode keeps the corresponding-source access visible in Settings: a link to the public source (set by that deployment's judge-config.js) next to the license links.
  function sourceLink() {
    var J = window.BOLKHATA_JUDGE, p = $('about-source'); if (!p) return; // shown in EVERY mode (local/Docker, owner and judge)
    var url = J && J.enabled === true && typeof J.sourceUrl === 'string' && /^https:\/\/[^\s<>"']+$/.test(J.sourceUrl) ? J.sourceUrl : 'https://github.com/Gopal432hz/bolkhata-wispr';
    p.replaceChildren(); p.hidden = false;
    if (!p.hidden) { var hi = !($('lang') && $('lang').value === 'en-IN'); p.appendChild(document.createTextNode(hi ? 'BolKhata का अपना कोड GPL-3.0 या बाद के संस्करण के तहत है। संबंधित सोर्स: ' : 'BolKhata\'s own code is licensed GPL-3.0-or-later. Corresponding source: ')); if (url) { var a = document.createElement('a'); a.href = url; a.textContent = url; a.rel = 'noopener'; p.appendChild(a); } else p.appendChild(document.createTextNode(hi ? 'लिंक इस डेमो की सेटिंग में तय होता है।' : 'the link is set in this demo\'s configuration.')); }
  }
  // public judge demo: records are fictional browser-only records, no account and no cloud (the normal text mentions a demo account, which does not exist there)
  var JDEMO = { 'en-IN': 'This is a fictional demo shop: please do not enter real customer details. Records stay in this browser only; there is no account and no cloud storage. Nothing is ordered, no message is sent to anyone, and supplier names shown here are made-up examples.', 'hi-IN': 'यह एक काल्पनिक डेमो दुकान है: कृपया असली ग्राहकों की जानकारी न डालें। रिकॉर्ड सिर्फ इसी ब्राउज़र में रहते हैं; कोई खाता या क्लाउड स्टोरेज नहीं है। कुछ भी ऑर्डर नहीं होता, किसी को संदेश नहीं जाता, और यहां दिखे सप्लायर नाम बनाए हुए उदाहरण हैं।' };
  function judgeMode() { return !!window.BOLKHATA_JUDGE && window.BOLKHATA_JUDGE.enabled === true; }
  function licenses() { var p = $('about-licenses'); if (!p) return; var l = $('lang') && $('lang').value === 'en-IN' ? 'en-IN' : 'hi-IN'; if (p.firstChild && p.firstChild.nodeType === 3) p.firstChild.textContent = T[l].licensesLead; }
  $('lang').addEventListener('change', function () { render(); licenses(); sourceLink(); });
  document.addEventListener('bolkhata-language-render', function () { render(); licenses(); sourceLink(); });
  render(); licenses(); sourceLink();compactUI();document.addEventListener('DOMContentLoaded',compactUI);$('lang').addEventListener('change',compactUI);document.addEventListener('bolkhata-language-render',compactUI);
})();
