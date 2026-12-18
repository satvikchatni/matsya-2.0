/**
 * Wording and input matching for the in-app WhatsApp bot. Konkani is in Devanagari and Tulu in
 * Kannada script; both need a native speaker's review.
 */
export type BotLang = 'kn' | 'hi' | 'en' | 'kok' | 'tulu';

/** Order of the language picker: replies 1 to 5. */
export const BOT_LANGS: BotLang[] = ['kn', 'hi', 'en', 'kok', 'tulu'];

export const LANGUAGE_PICKER =
  '⚓ *Matsya Marine Safety*\nChoose your language / ಭಾಷೆ / भाषा:\n\n' +
  '1. ಕನ್ನಡ (Kannada)\n2. हिन्दी (Hindi)\n3. English\n4. कोंकणी (Konkani)\n5. ತುಳು (Tulu)';

export interface BotCopy {
  menu: string;
  weatherTitle: string;
  swell: string;
  wind: string;
  coast: string;
  status: Record<'SAFE' | 'CAUTION' | 'DANGER' | 'INLAND', string>;
  simulated: string;
  offline: string;
  routeTitle: string;
  openMap: string;
  sosTitle: string;
  sosLogged: string;
  sosNotReached: string;
  sosReached: string;
  sosFailed: string;
  noGps: string;
  allClear: string;
  noActiveSos: string;
  resolveFailed: string;
  noAnswer: string;
}

export const BOT_COPY: Record<BotLang, BotCopy> = {
  en: {
    menu: '*Main Menu*\n1. 🌊 Weather\n2. 🧭 Harbour Route\n3. 🚨 SOS\n\nSend SAFE to close an SOS. Send "hi" to change language.',
    weatherTitle: 'Sea Weather',
    swell: 'Swell',
    wind: 'Wind',
    coast: 'Distance to coast',
    status: { SAFE: '🟢 SAFE', CAUTION: '🟡 CAUTION', DANGER: '🔴 DANGER', INLAND: 'ℹ️ INLAND' },
    simulated: 'Demo values, not a live INCOIS / IMD forecast.',
    offline: 'No connection: estimate from this device.',
    routeTitle: 'Nearest safe harbour',
    openMap: 'Open in Google Maps',
    sosTitle: 'SOS EMERGENCY ACTIVATED',
    sosLogged: 'Incident saved. Beacon active on Shore Command.',
    sosNotReached: 'NO emergency contact was alerted. Call 1554 or 112 now.',
    sosReached: 'Alert handed to Twilio for your contacts. Delivery not confirmed: also call 1554.',
    sosFailed: '❌ SOS was NOT sent. Call 1554 or 112 now.',
    noGps: 'No GPS position was sent.',
    allClear: '✅ ALL CLEAR. Your SOS is marked resolved.',
    noActiveSos: 'You have no active SOS from this chat.',
    resolveFailed: '⚠️ Could not close the SOS. It may still be active. Call 1554.',
    noAnswer: 'I could not get an answer. In an emergency call 1554 or 112.',
  },
  hi: {
    menu: '*मुख्य मेन्यू*\n1. 🌊 मौसम\n2. 🧭 बंदरगाह का रास्ता\n3. 🚨 SOS\n\nSOS बंद करने के लिए SAFE भेजें। भाषा बदलने के लिए "hi" भेजें।',
    weatherTitle: 'समुद्री मौसम',
    swell: 'लहर',
    wind: 'हवा',
    coast: 'तट से दूरी',
    status: { SAFE: '🟢 सुरक्षित', CAUTION: '🟡 सावधान', DANGER: '🔴 खतरा', INLAND: 'ℹ️ ज़मीन पर' },
    simulated: 'डेमो आँकड़े, लाइव INCOIS / IMD पूर्वानुमान नहीं।',
    offline: 'कनेक्शन नहीं: इस फ़ोन का अनुमान।',
    routeTitle: 'नज़दीकी सुरक्षित बंदरगाह',
    openMap: 'Google Maps में खोलें',
    sosTitle: 'SOS आपातकाल सक्रिय',
    sosLogged: 'घटना दर्ज हुई। Shore Command पर बीकन सक्रिय।',
    sosNotReached: 'किसी संपर्क को अलर्ट नहीं गया। अभी 1554 या 112 पर कॉल करें।',
    sosReached: 'अलर्ट Twilio को सौंपा गया। पहुँचने की पुष्टि नहीं: 1554 पर भी कॉल करें।',
    sosFailed: '❌ SOS नहीं गया। अभी 1554 या 112 पर कॉल करें।',
    noGps: 'GPS स्थिति नहीं भेजी गई।',
    allClear: '✅ सब ठीक। आपका SOS बंद कर दिया गया।',
    noActiveSos: 'इस चैट से कोई सक्रिय SOS नहीं है।',
    resolveFailed: '⚠️ SOS बंद नहीं हो सका, वह चालू हो सकता है। 1554 पर कॉल करें।',
    noAnswer: 'जवाब नहीं मिल सका। आपातकाल में 1554 या 112 पर कॉल करें।',
  },
  kn: {
    menu: '*ಮುಖ್ಯ ಮೆನು*\n1. 🌊 ಹವಾಮಾನ\n2. 🧭 ಬಂದರಿನ ಮಾರ್ಗ\n3. 🚨 SOS\n\nSOS ಮುಚ್ಚಲು SAFE ಕಳುಹಿಸಿ. ಭಾಷೆ ಬದಲಿಸಲು "hi" ಕಳುಹಿಸಿ.',
    weatherTitle: 'ಕಡಲ ಹವಾಮಾನ',
    swell: 'ಅಲೆ',
    wind: 'ಗಾಳಿ',
    coast: 'ತೀರದಿಂದ ದೂರ',
    status: { SAFE: '🟢 ಸುರಕ್ಷಿತ', CAUTION: '🟡 ಎಚ್ಚರಿಕೆ', DANGER: '🔴 ಅಪಾಯ', INLAND: 'ℹ️ ಒಳನಾಡು' },
    simulated: 'ಡೆಮೊ ಅಂಕಿಗಳು, ನೇರ INCOIS / IMD ಮುನ್ಸೂಚನೆ ಅಲ್ಲ.',
    offline: 'ಸಂಪರ್ಕವಿಲ್ಲ: ಈ ಫೋನಿನ ಅಂದಾಜು.',
    routeTitle: 'ಹತ್ತಿರದ ಸುರಕ್ಷಿತ ಬಂದರು',
    openMap: 'Google Maps ನಲ್ಲಿ ತೆರೆಯಿರಿ',
    sosTitle: 'SOS ತುರ್ತು ಸಕ್ರಿಯ',
    sosLogged: 'ಘಟನೆ ದಾಖಲಾಗಿದೆ. Shore Command ನಲ್ಲಿ ಬೀಕನ್ ಸಕ್ರಿಯ.',
    sosNotReached: 'ಯಾವುದೇ ಸಂಪರ್ಕಕ್ಕೆ ಎಚ್ಚರಿಕೆ ಹೋಗಿಲ್ಲ. ಈಗಲೇ 1554 ಅಥವಾ 112 ಗೆ ಕರೆ ಮಾಡಿ.',
    sosReached: 'ಎಚ್ಚರಿಕೆಯನ್ನು Twilio ಗೆ ನೀಡಲಾಗಿದೆ. ತಲುಪಿದ್ದು ಖಚಿತವಿಲ್ಲ: 1554 ಗೂ ಕರೆ ಮಾಡಿ.',
    sosFailed: '❌ SOS ಹೋಗಿಲ್ಲ. ಈಗಲೇ 1554 ಅಥವಾ 112 ಗೆ ಕರೆ ಮಾಡಿ.',
    noGps: 'GPS ಸ್ಥಳ ಕಳುಹಿಸಿಲ್ಲ.',
    allClear: '✅ ಎಲ್ಲವೂ ಸುರಕ್ಷಿತ. ನಿಮ್ಮ SOS ಮುಚ್ಚಲಾಗಿದೆ.',
    noActiveSos: 'ಈ ಚಾಟ್‌ನಿಂದ ಸಕ್ರಿಯ SOS ಇಲ್ಲ.',
    resolveFailed: '⚠️ SOS ಮುಚ್ಚಲಾಗಲಿಲ್ಲ, ಅದು ಸಕ್ರಿಯವಾಗಿರಬಹುದು. 1554 ಗೆ ಕರೆ ಮಾಡಿ.',
    noAnswer: 'ಉತ್ತರ ಸಿಗಲಿಲ್ಲ. ತುರ್ತಿನಲ್ಲಿ 1554 ಅಥವಾ 112 ಗೆ ಕರೆ ಮಾಡಿ.',
  },
  kok: {
    menu: '*मुखेल मेनू*\n1. 🌊 हवामान\n2. 🧭 बंदराची वाट\n3. 🚨 SOS\n\nSOS बंद करपाक SAFE धाडात. भास बदलपाक "hi" धाडात.',
    weatherTitle: 'दर्याचें हवामान',
    swell: 'ल्हार',
    wind: 'वारें',
    coast: 'दर्यावेळे सावन अंतर',
    status: { SAFE: '🟢 सुरक्षीत', CAUTION: '🟡 चतुराय', DANGER: '🔴 धोको', INLAND: 'ℹ️ जमनीर' },
    simulated: 'डेमो आंकडे, थेट INCOIS / IMD अदमास न्हय.',
    offline: 'जोडणी ना: ह्या फोनाचो अदमास.',
    routeTitle: 'लागींचें सुरक्षीत बंदर',
    openMap: 'Google Maps चेर उगडात',
    sosTitle: 'SOS आपत्काल सुरू',
    sosLogged: 'घडणूक नोंद जाली. Shore Command चेर बीकन सुरू.',
    sosNotReached: 'खंयच्याच संपर्काक शिटकावणी वचूंक ना. आतांच 1554 वा 112 चेर फोन करात.',
    sosReached: 'शिटकावणी Twilio कडेन दिल्या. पावल्या काय ना खात्री ना: 1554 चेरय फोन करात.',
    sosFailed: '❌ SOS वचूंक ना. आतांच 1554 वा 112 चेर फोन करात.',
    noGps: 'GPS सुवात धाडूंक ना.',
    allClear: '✅ सगळें बरें. तुमचो SOS बंद केला.',
    noActiveSos: 'ह्या चॅटींतल्यान चालू SOS ना.',
    resolveFailed: '⚠️ SOS बंद करूंक जालें ना, तो चालू आसूं येता. 1554 चेर फोन करात.',
    noAnswer: 'जाप मेळूंक ना. आपत्कालांत 1554 वा 112 चेर फोन करात.',
  },
  tulu: {
    menu: '*ಮುಖ್ಯ ಮೆನು*\n1. 🌊 ಹವಾಮಾನ\n2. 🧭 ಬಂದರ್‌ದ ಸಾದಿ\n3. 🚨 SOS\n\nSOS ಮುಚ್ಚ್ಯೆರೆ SAFE ಕಡಪುಡುಲೆ. ಭಾಷೆ ಬದಲ್ ಮಲ್ಪೆರೆ "hi" ಕಡಪುಡುಲೆ.',
    weatherTitle: 'ಕಡಲ ಹವಾಮಾನ',
    swell: 'ತೆರೆ',
    wind: 'ಗಾಳಿ',
    coast: 'ಕರೆಡ್ದ್ ದೂರ',
    status: { SAFE: '🟢 ಸುರಕ್ಷಿತ', CAUTION: '🟡 ಜಾಗ್ರತೆ', DANGER: '🔴 ಅಪಾಯ', INLAND: 'ℹ️ ನೆಲತ ಮಿತ್ತ್' },
    simulated: 'ಡೆಮೊ ಅಂಕೆಲು, ನೇರ INCOIS / IMD ಮುನ್ಸೂಚನೆ ಅತ್ತ್.',
    offline: 'ಸಂಪರ್ಕ ಇಜ್ಜಿ: ಈ ಫೋನ್‌ದ ಅಂದಾಜಿ.',
    routeTitle: 'ಕೈತಲ್‌ದ ಸುರಕ್ಷಿತ ಬಂದರ್',
    openMap: 'Google Maps ಡ್ ದೆಪ್ಪುಲೆ',
    sosTitle: 'SOS ತುರ್ತು ಸುರು ಆಂಡ್',
    sosLogged: 'ಘಟನೆ ದಾಖಲಾಂಡ್. Shore Command ಡ್ ಬೀಕನ್ ಉಂಡು.',
    sosNotReached: 'ಒವ್ವೇ ಸಂಪರ್ಕೊಗು ಎಚ್ಚರಿಕೆ ಪೋತಿಜಿ. ಇತ್ತೆನೆ 1554 ಅತ್ತಂಡ 112 ಗ್ ಫೋನ್ ಮಲ್ಪುಲೆ.',
    sosReached: 'ಎಚ್ಚರಿಕೆ Twilio ಗ್ ಕೊರ್ತ್ಂಡ್. ಎತ್ತ್‌ನ ಖಾತ್ರಿ ಇಜ್ಜಿ: 1554 ಗ್‌ಲಾ ಫೋನ್ ಮಲ್ಪುಲೆ.',
    sosFailed: '❌ SOS ಪೋತಿಜಿ. ಇತ್ತೆನೆ 1554 ಅತ್ತಂಡ 112 ಗ್ ಫೋನ್ ಮಲ್ಪುಲೆ.',
    noGps: 'GPS ಜಾಗೆ ಕಡಪುಡಿಜಿ.',
    allClear: '✅ ಮಾತಲಾ ಸರಿ. ನಿಕ್ಲೆನ SOS ಮುಚ್ಚ್ಂಡ್.',
    noActiveSos: 'ಈ ಚಾಟ್‌ಡ್ದ್ ಒವ್ವೇ SOS ಇಜ್ಜಿ.',
    resolveFailed: '⚠️ SOS ಮುಚ್ಚ್ಯೆರೆ ಆಯಿಜಿ, ಅವು ಇತ್ತೆಲಾ ಉಪ್ಪು. 1554 ಗ್ ಫೋನ್ ಮಲ್ಪುಲೆ.',
    noAnswer: 'ಉತ್ತರ ತಿಕ್ಕಿಜಿ. ತುರ್ತುಡು 1554 ಅತ್ತಂಡ 112 ಗ್ ಫೋನ್ ಮಲ್ಪುಲೆ.',
  },
};

const DISTRESS_EXACT = new Set([
  'sos', 'help', 'help me', 'mayday', 'bachao', 'बचाओ', 'मदद', 'मदत', 'ಸಹಾಯ', 'ಸಹಾಯ ಮಾಡಿ', 'ರಕ್ಷಿಸಿ',
]);
const DISTRESS_PHRASES =
  /engine (has )?(stopped|failed|dead)|sinking|man overboard|capsiz|taking (on )?water|need help|emergency help|इंजन बंद|नाव डूब|ಎಂಜಿನ್ ನಿಂತ|ದೋಣಿ ಮುಳುಗ/;
const QUESTION = /\?\s*$|^(what|how|if|when|should|can|is|do)\b/;

export function normalizeInput(text: string): string {
  return text.toLowerCase().replace(/🚨/g, '').replace(/[.!,*]+$/g, '').trim();
}

/** True only for a call for help, not for a question about emergencies. */
export function isDistress(text: string): boolean {
  const value = normalizeInput(text);
  if (DISTRESS_EXACT.has(value)) return true;
  return !QUESTION.test(value) && DISTRESS_PHRASES.test(value);
}

export const isWeatherQuery = (value: string): boolean =>
  value === '1' || /^(weather|sea weather|wave|waves|wind|मौसम|ಹವಾಮಾನ|हवामान)$/.test(value);
