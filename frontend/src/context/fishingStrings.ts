/**
 * Text for the Fishing Zones cards. Zone data arrives from the backend in English, so names,
 * species, harbours and notes are translated here by their English value; anything unknown
 * (for example a zone added later) is shown as sent. Malayalam and Tamil keep the English data.
 * Konkani is in Devanagari and Tulu in Kannada script; both need a native speaker's review.
 */
import type { AppLanguage, TranslationBundle } from './translations';

type Lang4 = 'hi' | 'kn' | 'kok' | 'tulu';
/** One phrase in [Hindi, Kannada, Konkani, Tulu]. */
type Row = [string, string, string, string];

const COLUMN: Record<Lang4, number> = { hi: 0, kn: 1, kok: 2, tulu: 3 };

const UI = {
  findCatch: ['मछली खोजें', 'ಮೀನು ಹುಡುಕಿ', 'मासळी सोदात', 'ಮೀನ್ ನಾಡ್ಲೆ'],
  popularCatch: ['लोकप्रिय मछली', 'ಜನಪ್ರಿಯ ಮೀನು', 'लोकांक आवडटी मासळी', 'ಮಸ್ತ್ ತಿಕ್ಕುನ ಮೀನ್'],
  allSpecies: ['सभी मछलियां', 'ಎಲ್ಲಾ ಮೀನುಗಳು', 'सगळी मासळी', 'ಮಾತ ಮೀನ್'],
  searchPlaceholder: ['मछली या क्षेत्र खोजें', 'ಮೀನು ಅಥವಾ ವಲಯ ಹುಡುಕಿ', 'मासळी वा वाठार सोदात', 'ಮೀನ್ ಅತ್ತಂಡ ಜಾಗೆ ನಾಡ್ಲೆ'],
  depth: ['गहराई', 'ಆಳ', 'खोलाय', 'ಆಳ'],
  catchProb: ['मछली मिलने की संभावना', 'ಮೀನು ಸಿಗುವ ಸಾಧ್ಯತೆ', 'मासळी मेळपाची शक्यताय', 'ಮೀನ್ ತಿಕ್ಕುನ ಸಾಧ್ಯತೆ'],
  km: ['कि.मी.', 'ಕಿ.ಮೀ.', 'कि.मी.', 'ಕಿ.ಮೀ.'],
} satisfies Record<string, Row>;

const ENGLISH_UI: Record<keyof typeof UI, string> = {
  findCatch: 'Find Catch',
  popularCatch: 'Popular Catch',
  allSpecies: 'All Species',
  searchPlaceholder: 'Search Mackerel, Sardine, Pomfret, Tuna, Kingfish...',
  depth: 'depth',
  catchProb: 'catch prob',
  km: 'km',
};

const DATA: Record<string, Row> = {
  // Zone type, confidence, harbour risk
  PFZ: ['संभावित मत्स्य क्षेत्र', 'ಸಂಭಾವ್ಯ ಮೀನು ವಲಯ', 'मासळी मेळपाचो वाठार', 'ಮೀನ್ ತಿಕ್ಕುನ ವಲಯ'],
  FAD: ['मछली आकर्षण यंत्र', 'ಮೀನು ಆಕರ್ಷಕ ಸಾಧನ', 'मासळी ओडपी साधन', 'ಮೀನ್ ಒಯ್ಪುನ ಸಾಧನ'],
  REEF: ['चट्टान क्षेत्र', 'ಬಂಡೆ ಸಾಲು', 'खडपांचो वाठार', 'ಕಲ್ಲ್ ಸಾಲ್'],
  High: ['ऊँचा', 'ಹೆಚ್ಚು', 'चड', 'ಎಚ್ಚ'],
  Medium: ['मध्यम', 'ಮಧ್ಯಮ', 'मध्यम', 'ಮಧ್ಯಮ'],
  Low: ['कम', 'ಕಡಿಮೆ', 'उणें', 'ಕಮ್ಮಿ'],
  GO: ['सुरक्षित', 'ಸುರಕ್ಷಿತ', 'सुरक्षीत', 'ಸುರಕ್ಷಿತ'],
  CAUTION: ['सावधान', 'ಎಚ್ಚರಿಕೆ', 'चतुराय', 'ಜಾಗ್ರತೆ'],
  NO_GO: ['मत जाएं', 'ಹೋಗಬೇಡಿ', 'वचूं नाकात', 'ಪೋವೊಡ್ಚಿ'],
  NO_DATA: ['डेटा नहीं', 'ಮಾಹಿತಿ ಇಲ್ಲ', 'म्हायती ना', 'ಮಾಹಿತಿ ಇಜ್ಜಿ'],

  // Species
  'Indian Mackerel (Bangude)': ['बांगड़ा', 'ಬಂಗುಡೆ', 'बांगडो', 'ಬಂಗುಡೆ'],
  'Indian Mackerel': ['बांगड़ा', 'ಬಂಗುಡೆ', 'बांगडो', 'ಬಂಗುಡೆ'],
  Mackerel: ['बांगड़ा', 'ಬಂಗುಡೆ', 'बांगडो', 'ಬಂಗುಡೆ'],
  'Oil Sardine': ['तारली', 'ಬೂತಾಯಿ', 'तारली', 'ಬೂತಾಯಿ'],
  'Indian Oil Sardine': ['तारली', 'ಬೂತಾಯಿ', 'तारली', 'ಬೂತಾಯಿ'],
  Sardine: ['तारली', 'ಬೂತಾಯಿ', 'तारली', 'ಬೂತಾಯಿ'],
  Pomfret: ['पॉम्फ्रेट', 'ಮಾಂಜಿ', 'पापलेट', 'ಮಾಂಜಿ'],
  'Silver Pomfret': ['सफेद पॉम्फ्रेट', 'ಬಿಳಿ ಮಾಂಜಿ', 'धवें पापलेट', 'ಬೊಳ್ದು ಮಾಂಜಿ'],
  'Black Pomfret': ['काला पॉम्फ्रेट', 'ಕಪ್ಪು ಮಾಂಜಿ', 'हलवो', 'ಕಪ್ಪು ಮಾಂಜಿ'],
  Kingfish: ['सुरमई', 'ಅಂಜಲ್', 'इसवण', 'ಅಂಜಲ್'],
  'Kingfish (Surmai)': ['सुरमई', 'ಅಂಜಲ್', 'इसवण', 'ಅಂಜಲ್'],
  'Seer Fish': ['सुरमई', 'ಅಂಜಲ್', 'विसवण', 'ಅಂಜಲ್'],
  Tuna: ['टूना', 'ಕೇದರ್', 'कूपा', 'ಕೇದರ್'],
  'Yellowfin Tuna': ['येलोफिन टूना', 'ಹಳದಿ ರೆಕ್ಕೆ ಕೇದರ್', 'हळदुवो कूपा', 'ಮಂಜಲ್ ಕೇದರ್'],
  Queenfish: ['क्वीनफिश', 'ಕ್ವೀನ್‌ಫಿಶ್', 'क्वीनफिश', 'ಕ್ವೀನ್‌ಫಿಶ್'],
  Cobia: ['कोबिया', 'ಮುಡುವಲ್', 'मोडसो', 'ಮುಡುವಲ್'],
  Sailfish: ['सेलफिश', 'ಸೈಲ್‌ಫಿಶ್', 'सेलफिश', 'ಸೈಲ್‌ಫಿಶ್'],
  'Dorado (Mahi-Mahi)': ['माही-माही', 'ಮಾಹಿ-ಮಾಹಿ', 'माही-माही', 'ಮಾಹಿ-ಮಾಹಿ'],
  'Red Snapper': ['लाल स्नैपर', 'ಕೆಂಬೇರಿ', 'तामोशी', 'ಕೆಂಬೇರಿ'],
  'Ribbon Fish': ['रिबन मछली', 'ಪಾಂಬೋಲ್', 'बाले', 'ಪಾಂಬೋಲ್'],
  'Grouper (Kallu)': ['ग्रूपर', 'ಕಲ್ಲು ಮೀನು', 'गोब्रो', 'ಕಲ್ಲ್ ಮೀನ್'],
  Trevally: ['ट्रेवली', 'ಕೊಕ್ಕರ್', 'कोकर', 'ಕೊಕ್ಕರ್'],
  Barracuda: ['बैराकुडा', 'ಓಲೆ ಮೀನು', 'फार', 'ಓಲೆ ಮೀನ್'],
  'Silver Belly': ['सिल्वर बेली', 'ಕುರ್ಚಿ', 'खापी', 'ಕುರ್ಚಿ'],
  Anchovy: ['एन्कोवी', 'ನೆತ್ತೋಲಿ', 'तारलें', 'ನಂಗ್'],

  // Harbours
  'Malpe Fishing Harbour': ['मल्पे मत्स्य बंदरगाह', 'ಮಲ್ಪೆ ಮೀನುಗಾರಿಕಾ ಬಂದರು', 'मल्पे मासळी बंदर', 'ಮಲ್ಪೆ ಮೀನ್‌ದ ಬಂದರ್'],
  'Malpe Fishing Harbor': ['मल्पे मत्स्य बंदरगाह', 'ಮಲ್ಪೆ ಮೀನುಗಾರಿಕಾ ಬಂದರು', 'मल्पे मासळी बंदर', 'ಮಲ್ಪೆ ಮೀನ್‌ದ ಬಂದರ್'],
  'Mangaluru Old Port': ['मंगलूरु पुराना बंदरगाह', 'ಮಂಗಳೂರು ಹಳೆ ಬಂದರು', 'मंगळूर पोरणें बंदर', 'ಕುಡ್ಲದ ಪರತ್ತ್ ಬಂದರ್'],
  'Karwar Baithkol Harbour': ['कारवार बैतकोल बंदरगाह', 'ಕಾರವಾರ ಬೈತಖೋಲ್ ಬಂದರು', 'कारवार बैतखोल बंदर', 'ಕಾರವಾರ ಬೈತಖೋಲ್ ಬಂದರ್'],
  'Karwar Harbour': ['कारवार बंदरगाह', 'ಕಾರವಾರ ಬಂದರು', 'कारवार बंदर', 'ಕಾರವಾರ ಬಂದರ್'],

  // Zone names
  'Devgad Island Moored FAD': ['देवगढ़ द्वीप FAD', 'ದೇವಗಢ ದ್ವೀಪ FAD', 'देवगड जुंवो FAD', 'ದೇವಗಢ ಕುದ್ರುದ FAD'],
  'Karwar Offshore Upwelling': ['कारवार अपतटीय उत्प्रवाह', 'ಕಾರವಾರ ಆಳಸಮುದ್ರ ಉಕ್ಕು ವಲಯ', 'कारवार दर्या उमाळो वाठार', 'ಕಾರವಾರ ಕಡಲ ಉಕ್ಕು ವಲಯ'],
  'Kaup Bank Tuna Shelf': ['कापु टूना तट', 'ಕಾಪು ಕೇದರ್ ದಿಬ್ಬ', 'कापू कूपा वाठार', 'ಕಾಪು ಕೇದರ್ ದಿಡ್ಡೆ'],
  'Kundapura Shoal Ridge': ['कुंदापुर उथला टीला', 'ಕುಂದಾಪುರ ಮರಳು ದಿಣ್ಣೆ', 'कुंदापूर उथळ वाठार', 'ಕುಂದಾಪುರ ಪೊಯ್ಯೆ ದಿಡ್ಡೆ'],
  'Malpe Chlorophyll Upwelling': ['मल्पे क्लोरोफिल उत्प्रवाह', 'ಮಲ್ಪೆ ಕ್ಲೋರೋಫಿಲ್ ಉಕ್ಕು ವಲಯ', 'मल्पे क्लोरोफिल उमाळो', 'ಮಲ್ಪೆ ಕ್ಲೋರೋಫಿಲ್ ಉಕ್ಕು ವಲಯ'],
  'Netravati Thermal Front': ['नेत्रावती ताप सीमा', 'ನೇತ್ರಾವತಿ ಉಷ್ಣ ಮುಂಚೂಣಿ', 'नेत्रावती उश्णताय शीम', 'ನೇತ್ರಾವತಿ ಬೆಚ್ಚ ನೀರ್‌ದ ಗಡಿ'],
  'Panambur Natural Shoal Reef': ['पणम्बूर प्राकृतिक चट्टान', 'ಪಣಂಬೂರು ನೈಸರ್ಗಿಕ ಬಂಡೆ ಸಾಲು', 'पणंबूर सैमीक खडप', 'ಪಣಂಬೂರು ಕಲ್ಲ್ ಸಾಲ್'],
  "St. Mary's Island Reef FAD": ['सेंट मैरी द्वीप FAD', 'ಸೇಂಟ್ ಮೇರಿ ದ್ವೀಪ FAD', 'सेंट मेरी जुंवो FAD', 'ಸೇಂಟ್ ಮೇರಿ ಕುದ್ರುದ FAD'],
  'Suratkal DeepFAD-1': ['सुरतकल डीप FAD-1', 'ಸುರತ್ಕಲ್ ಆಳ FAD-1', 'सुरतकल खोल FAD-1', 'ಸುರತ್ಕಲ್ ಆಳ FAD-1'],
  'Ullal Sardine Upwelling Belt': ['उल्लाल तारली पट्टी', 'ಉಳ್ಳಾಲ ಬೂತಾಯಿ ಪಟ್ಟಿ', 'उळ्ळाल तारली पट्टो', 'ಉಳ್ಳಾಲ ಬೂತಾಯಿ ಪಟ್ಟಿ'],
  'Malpe 18-Fathom Sardine & Mackerel Shelf': ['मल्पे 18-फैदम तारली व बांगड़ा तट', 'ಮಲ್ಪೆ 18-ಮಾರು ಬೂತಾಯಿ-ಬಂಗುಡೆ ವಲಯ', 'मल्पे 18-वांव तारली-बांगडो वाठार', 'ಮಲ್ಪೆ 18-ಮಾರ್ ಬೂತಾಯಿ-ಬಂಗುಡೆ ವಲಯ'],
  'Mangaluru Pelagic Sardine & Pomfret Bank': ['मंगलूरु तारली व पॉम्फ्रेट तट', 'ಮಂಗಳೂರು ಬೂತಾಯಿ-ಮಾಂಜಿ ದಿಬ್ಬ', 'मंगळूर तारली-पापलेट वाठार', 'ಕುಡ್ಲ ಬೂತಾಯಿ-ಮಾಂಜಿ ದಿಡ್ಡೆ'],
  'Kaup Offshore Kingfish & Tuna Drop': ['कापु सुरमई व टूना क्षेत्र', 'ಕಾಪು ಅಂಜಲ್-ಕೇದರ್ ವಲಯ', 'कापू इसवण-कूपा वाठार', 'ಕಾಪು ಅಂಜಲ್-ಕೇದರ್ ವಲಯ'],
  'Karwar Outer Reef Pomfret & Kingfish Zone': ['कारवार बाहरी चट्टान क्षेत्र', 'ಕಾರವಾರ ಹೊರ ಬಂಡೆ ವಲಯ', 'कारवार भायलो खडप वाठार', 'ಕಾರವಾರ ಪಿದಯಿದ ಕಲ್ಲ್ ವಲಯ'],

  // Advisory notes
  'High-visibility anchored FAD near Devgad lighthouse channel.': [
    'देवगढ़ लाइटहाउस चैनल के पास साफ दिखने वाला लंगर वाला FAD।',
    'ದೇವಗಢ ದೀಪಸ್ತಂಭ ಕಾಲುವೆಯ ಬಳಿ ಎದ್ದು ಕಾಣುವ ಲಂಗರು ಹಾಕಿದ FAD.',
    'देवगड दिव्याघरा लागीं बरो दिसपी नांगरिल्लो FAD.',
    'ದೇವಗಢ ದೀಪಸ್ತಂಭದ ಕೈತಲ್ ತೋಜುನ ಲಂಗರ್ ಪಾಡಿನ FAD.',
  ],
  'Cool nutrient-rich water plume 11 km west of Baithkol inside safe territorial waters.': [
    'बैतकोल से 11 कि.मी. पश्चिम, सुरक्षित जलसीमा में पोषक ठंडा पानी।',
    'ಬೈತಖೋಲ್‌ನಿಂದ 11 ಕಿ.ಮೀ. ಪಶ್ಚಿಮಕ್ಕೆ, ಸುರಕ್ಷಿತ ಜಲಗಡಿಯೊಳಗೆ ಪೋಷಕಾಂಶಭರಿತ ತಂಪು ನೀರು.',
    'बैतखोला सावन 11 कि.मी. अस्तंतेक, सुरक्षीत उदकांत पोशक थंड उदक.',
    'ಬೈತಖೋಲ್‌ಡ್ದ್ 11 ಕಿ.ಮೀ. ಪಡ್ಡಾಯಿ, ಸುರಕ್ಷಿತ ಕಡಲ್‌ಡ್ ತಂಪು ನೀರ್.',
  ],
  'Outer shelf break with warm eddy edge favourable for large pelagics.': [
    'बाहरी तट ढलान पर गर्म भंवर, बड़ी मछलियों के लिए अनुकूल।',
    'ಹೊರ ಕಡಲ ಇಳಿಜಾರಿನ ಬೆಚ್ಚನೆಯ ಸುಳಿ, ದೊಡ್ಡ ಮೀನುಗಳಿಗೆ ಅನುಕೂಲ.',
    'भायल्या देंवतेर उश्ण भोंवर, व्हड मासळे खातीर बरें.',
    'ಪಿದಯಿದ ಕಡಲ್‌ದ ಬೆಚ್ಚ ಸುಳಿ, ಮಲ್ಲ ಮೀನ್‌ಲೆಗ್ ಎಡ್ಡೆ.',
  ],
  'Demersal feeding bank south of Kundapura estuary plume.': [
    'कुंदापुर मुहाने के दक्षिण में तल की मछलियों का भोजन क्षेत्र।',
    'ಕುಂದಾಪುರ ಅಳಿವೆಯ ದಕ್ಷಿಣಕ್ಕೆ ತಳ ಮೀನುಗಳ ಆಹಾರ ತಾಣ.',
    'कुंदापूर खाडयेच्या दक्षिणेक तळाच्या मासळेचो खाणां वाठार.',
    'ಕುಂದಾಪುರ ಅಳಿವೆದ ತೆನ್ಕಾಯಿ ಅಡಿತ ಮೀನ್‌ಲೆ ತೀನಿದ ಜಾಗೆ.',
  ],
  'Active coastal upwelling band spotted on MODIS-Aqua pass.': [
    'MODIS-Aqua उपग्रह पर सक्रिय तटीय उत्प्रवाह पट्टी दिखी।',
    'MODIS-Aqua ಉಪಗ್ರಹದಲ್ಲಿ ಸಕ್ರಿಯ ಕರಾವಳಿ ನೀರುಕ್ಕು ಪಟ್ಟಿ ಕಂಡಿದೆ.',
    'MODIS-Aqua उपग्रहाचेर सक्रीय दर्यावेळी उमाळो पट्टो दिसला.',
    'MODIS-Aqua ಉಪಗ್ರಹೊಡು ಕರಾವಳಿದ ನೀರ್ ಉಕ್ಕುನ ಪಟ್ಟಿ ತೋಜಿಂಡ್.',
  ],
  'Strong thermal gradient 13 km WSW of Netravati bar mouth; high pelagic bait density.': [
    'नेत्रावती मुहाने से 13 कि.मी. पश्चिम-दक्षिण-पश्चिम में तेज़ ताप अंतर; चारा मछली भरपूर।',
    'ನೇತ್ರಾವತಿ ಅಳಿವೆಯಿಂದ 13 ಕಿ.ಮೀ. ಪಶ್ಚಿಮ-ನೈಋತ್ಯಕ್ಕೆ ತೀವ್ರ ಉಷ್ಣ ವ್ಯತ್ಯಾಸ; ಸಣ್ಣ ಮೀನು ಹೇರಳ.',
    'नेत्रावती तोंडा सावन 13 कि.मी. अस्तंत-नैऋत्येक उश्णतायेंत व्हड फरक; ल्हान मासळी भरपूर.',
    'ನೇತ್ರಾವತಿ ಅಳಿವೆಡ್ದ್ 13 ಕಿ.ಮೀ. ದೂರೊಡು ಬೆಚ್ಚದ ವ್ಯತ್ಯಾಸ; ಎಲ್ಯ ಮೀನ್ ಮಸ್ತ್.',
  ],
  'Rocky shoal aggregation ideal for hook-and-line reef fish.': [
    'चट्टानी उथला क्षेत्र, काँटा-डोर से चट्टानी मछली पकड़ने के लिए उत्तम।',
    'ಕಲ್ಲುಬಂಡೆ ದಿಣ್ಣೆ, ಗಾಳ ಮೀನುಗಾರಿಕೆಗೆ ಸೂಕ್ತ.',
    'खडपांचो उथळ वाठार, गरयेक बरो.',
    'ಕಲ್ಲ್‌ದ ದಿಡ್ಡೆ, ಗಾಳ ಪಾಡ್ಯೆರೆ ಎಡ್ಡೆ.',
  ],
  "Sheltered reef buoy West of St. Mary's Island; short run from Malpe Harbour.": [
    'सेंट मैरी द्वीप के पश्चिम में सुरक्षित बॉय; मल्पे बंदरगाह से कम दूरी।',
    'ಸೇಂಟ್ ಮೇರಿ ದ್ವೀಪದ ಪಶ್ಚಿಮಕ್ಕೆ ಆಶ್ರಿತ ತೇಲುಗುರುತು; ಮಲ್ಪೆ ಬಂದರಿನಿಂದ ಹತ್ತಿರ.',
    'सेंट मेरी जुंव्याच्या अस्तंतेक आसरो आशिल्लो बॉय; मल्पे बंदरा सावन लागीं.',
    'ಸೇಂಟ್ ಮೇರಿ ಕುದ್ರುದ ಪಡ್ಡಾಯಿ ಸುರಕ್ಷಿತ ಬಾಯ್; ಮಲ್ಪೆ ಬಂದರ್‌ಡ್ದ್ ಕೈತಲ್.',
  ],
  'Sub-surface moored FAD at 48m contour; maintain lookout for cargo lanes.': [
    '48 मी. गहराई पर पानी के नीचे FAD; मालवाहक जहाज़ मार्ग पर नज़र रखें।',
    '48 ಮೀ. ಆಳದಲ್ಲಿ ನೀರೊಳಗಿನ FAD; ಸರಕು ಹಡಗು ಮಾರ್ಗದ ಬಗ್ಗೆ ನಿಗಾ ಇರಲಿ.',
    '48 मी. खोलायेर उदका पोंदचो FAD; मालाच्या तारवांचेर नदर दवरात.',
    '48 ಮೀ. ಆಳೊಡು ನೀರ್‌ದ ಅಡಿತ FAD; ಸರಕ್ ಹಡಗ್‌ಲೆಡ ಜಾಗ್ರತೆ.',
  ],
  'Chlorophyll-a plankton bloom front feeding small pelagic shoals.': [
    'प्लवक की बहार, छोटी मछलियों के झुंड का भोजन क्षेत्र।',
    'ಪ್ಲವಕ ಸಮೃದ್ಧಿ, ಸಣ್ಣ ಮೀನು ಗುಂಪುಗಳ ಆಹಾರ ವಲಯ.',
    'प्लवक वाड, ल्हान मासळेच्या तांड्यांचें खाण.',
    'ಪ್ಲವಕ ಮಸ್ತ್ ಉಂಡು, ಎಲ್ಯ ಮೀನ್‌ದ ಗುಂಪುಲೆಗ್ ತೀನಿ.',
  ],
  '15-20 fathom contour chlorophyll front detected (~28.4°C SST).': [
    '15-20 फैदम पर क्लोरोफिल सीमा (~28.4°C)।',
    '15-20 ಮಾರು ಆಳದಲ್ಲಿ ಕ್ಲೋರೋಫಿಲ್ ಮುಂಚೂಣಿ (~28.4°C).',
    '15-20 वांव खोलायेर क्लोरोफिल शीम (~28.4°C).',
    '15-20 ಮಾರ್ ಆಳೊಡು ಕ್ಲೋರೋಫಿಲ್ (~28.4°C).',
  ],
  'High upwelling productivity along 16 fathom coastal shelf.': [
    '16 फैदम तट पर भरपूर उत्प्रवाह।',
    '16 ಮಾರು ಕರಾವಳಿ ತಳದಲ್ಲಿ ಹೆಚ್ಚಿನ ನೀರುಕ್ಕು ಉತ್ಪಾದಕತೆ.',
    '16 वांव दर्यावेळेर बरो उमाळो.',
    '16 ಮಾರ್ ಕರಾವಳಿಡ್ ನೀರ್ ಉಕ್ಕು ಜಾಸ್ತಿ.',
  ],
  'Offshore thermal front supporting pelagic tuna and kingfish schools.': [
    'अपतटीय ताप सीमा, टूना और सुरमई के झुंड।',
    'ಆಳಸಮುದ್ರ ಉಷ್ಣ ಮುಂಚೂಣಿ, ಕೇದರ್ ಮತ್ತು ಅಂಜಲ್ ಗುಂಪುಗಳು.',
    'दर्यांतली उश्ण शीम, कूपा आनी इसवणाचे तांडे.',
    'ಕಡಲ ಬೆಚ್ಚದ ಗಡಿ, ಕೇದರ್ ಬೊಕ್ಕ ಅಂಜಲ್ ಗುಂಪು.',
  ],
  'Rocky shelf edge with moderate plankton bloom indicator.': [
    'चट्टानी किनारा, मध्यम प्लवक।',
    'ಕಲ್ಲಿನ ಅಂಚು, ಮಧ್ಯಮ ಪ್ಲವಕ.',
    'खडपाळ कड, मध्यम प्लवक.',
    'ಕಲ್ಲ್‌ದ ಅಂಚಿ, ಮಧ್ಯಮ ಪ್ಲವಕ.',
  ],
  'Satellite-derived heuristic hint only, not an official PFZ or catch guarantee.': [
    'केवल उपग्रह अनुमान; यह आधिकारिक PFZ या मछली की गारंटी नहीं है।',
    'ಉಪಗ್ರಹ ಅಂದಾಜು ಮಾತ್ರ; ಅಧಿಕೃತ PFZ ಅಥವಾ ಮೀನಿನ ಖಾತರಿ ಅಲ್ಲ.',
    'फकत उपग्रह अदमास; अधिकृत PFZ वा मासळेची हमी न्हय.',
    'ಉಪಗ್ರಹ ಅಂದಾಜಿ ಮಾತ್ರ; ಅಧಿಕೃತ PFZ ಅತ್ತ್, ಮೀನ್‌ದ ಖಾತ್ರಿ ಇಜ್ಜಿ.',
  ],
};

/** Species, zone, harbour, note or status text in the chosen language, else as received. */
export function translateFishData(value: string, lang: AppLanguage): string {
  const column = COLUMN[lang as Lang4];
  return column === undefined ? value : (DATA[value]?.[column] ?? value);
}

export function fishUi(key: keyof typeof UI, lang: AppLanguage): string {
  const column = COLUMN[lang as Lang4];
  return column === undefined ? ENGLISH_UI[key] : UI[key][column];
}

/** Konkani and Tulu reuse the Hindi / Kannada bundle, with their own Fishing Zones labels. */
export const KONKANI_FISH_LABELS: Partial<TranslationBundle> = {
  fishPageTitle: 'मासळी वाठार आनी PFZ नकासो',
  fishPageSub: 'सुरक्षा तपासणी सयत लागींचे PFZ आनी FAD वाठार.',
  fishFilterAll: 'सगळे वाठार',
  fishNavigateBtn: 'वाठाराची वाट दाखयात',
  fishNavigatingBanner: 'चालू वाट',
  fishSafeBadge: 'मासळी धरपाक सुरक्षीत (GO)',
  fishCautionBadge: 'चतुराय गरजेची',
  fishHoldBadge: 'हवामान / शीम आडखळ (NO-GO)',
  fishWeatherHoldWarn: 'वायट हवामान वा निर्बंद वाठाराक लागून हांगा आतां वचूं नाकात.',
  fishSstLabel: 'दर्याचें तापमान (SST)',
  fishChlLabel: 'क्लोरोफिल-a',
  fishDepthLabel: 'उदकाची खोलाय',
  fishConfidenceLabel: 'विस्वास',
  fishSpeciesLabel: 'मेळूं येता ती मासळी',
  fishOverlayToggle: 'मासळी वाठार (PFZ)',
  fishEtaLabel: 'वेळ (8 नॉट)',
  fishHintDisclaimer: 'फकत उपग्रह सुचोवणी — INCOIS आनी तटरक्षक (1554) सल्लो पाळात.',
};

export const TULU_FISH_LABELS: Partial<TranslationBundle> = {
  fishPageTitle: 'ಮೀನ್ ತಿಕ್ಕುನ ಜಾಗೆ ಬೊಕ್ಕ PFZ ನಕ್ಷೆ',
  fishPageSub: 'ಸುರಕ್ಷತೆ ತೂದು ಕೈತಲ್‌ದ PFZ ಬೊಕ್ಕ FAD ವಲಯೊಲು.',
  fishFilterAll: 'ಮಾತ ವಲಯೊಲು',
  fishNavigateBtn: 'ವಲಯಗ್ ಸಾದಿ ತೋಜಾಲೆ',
  fishNavigatingBanner: 'ಇತ್ತೆದ ಸಾದಿ',
  fishSafeBadge: 'ಮೀನ್ ಪತ್ತ್ಯೆರೆ ಸುರಕ್ಷಿತ (GO)',
  fishCautionBadge: 'ಜಾಗ್ರತೆ ಬೋಡು',
  fishHoldBadge: 'ಹವಾಮಾನ / ಗಡಿ ತಡೆ (NO-GO)',
  fishWeatherHoldWarn: 'ಹವಾಮಾನ ಅತ್ತಂಡ ನಿರ್ಬಂಧಿತ ಗಡಿಡ್ದಾವರ ಇತ್ತೆ ಮೂಲು ಪೋವೊಡ್ಚಿ.',
  fishSstLabel: 'ಕಡಲ ಬೆಚ್ಚ (SST)',
  fishChlLabel: 'ಕ್ಲೋರೋಫಿಲ್-a',
  fishDepthLabel: 'ನೀರ್‌ದ ಆಳ',
  fishConfidenceLabel: 'ನಂಬಿಕೆ',
  fishSpeciesLabel: 'ತಿಕ್ಕುನ ಮೀನ್‌ಲು',
  fishOverlayToggle: 'ಮೀನ್ ವಲಯೊಲು (PFZ)',
  fishEtaLabel: 'ಪೊರ್ತು (8 ನಾಟ್)',
  fishHintDisclaimer: 'ಉಪಗ್ರಹ ಸೂಚನೆ ಮಾತ್ರ — INCOIS ಬೊಕ್ಕ ಕೋಸ್ಟ್ ಗಾರ್ಡ್ (1554) ಸೂಚನೆ ಪಾಲಿಸುಲೆ.',
};
