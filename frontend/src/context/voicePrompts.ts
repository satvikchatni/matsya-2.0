import type { AppLanguage } from './translations';

export interface VoiceQuickPrompt {
  id: 'safeGo' | 'waveWind' | 'cyclone' | 'harbour' | 'emergency';
  label: string;
  query: string;
}

export interface VoiceGuideUiCopy {
  micTooShort: string;
  listenBtn: string;
  stopBtn: string;
  youAskedLabel: string;
  activeSitePrefix: string;
  sosLinkLabel: string;
  prompts: VoiceQuickPrompt[];
}

const BASE_VOICE_GUIDE_COPY: Record<Exclude<AppLanguage, 'kok' | 'tulu'>, VoiceGuideUiCopy> = {
  en: {
    micTooShort: 'Hold and speak clearly for at least 1 second.',
    listenBtn: 'Listen',
    stopBtn: 'Stop',
    youAskedLabel: 'You asked',
    activeSitePrefix: 'Harbour Context',
    sosLinkLabel: 'Open Emergency SOS Screen',
    prompts: [
      { id: 'safeGo', label: 'Is it safe to go fishing today?', query: 'Is it safe to go fishing today?' },
      { id: 'waveWind', label: 'What are the wave height and wind speed?', query: 'What are the wave height and wind speed right now?' },
      { id: 'cyclone', label: 'Any cyclone or storm warning?', query: 'Is there any cyclone or storm warning right now?' },
      { id: 'harbour', label: 'Where is the nearest safe harbour?', query: 'Where is the nearest safe harbour and what direction should I steer?' },
      { id: 'emergency', label: 'Emergency Coast Guard help', query: 'Emergency help needed at sea. Who do I call and what should I do?' },
    ],
  },
  hi: {
    micTooShort: 'कृपया कम से कम 1 सेकंड तक स्पष्ट बोलें।',
    listenBtn: 'सुनें',
    stopBtn: 'रोकें',
    youAskedLabel: 'आपका सवाल',
    activeSitePrefix: 'नज़दीकी बंदरगाह',
    sosLinkLabel: 'आपातकालीन SOS पेज खोलें',
    prompts: [
      { id: 'safeGo', label: 'क्या आज मछली पकड़ने जाना सुरक्षित है?', query: 'क्या आज मछली पकड़ने जाना सुरक्षित है?' },
      { id: 'waveWind', label: 'लहरों की ऊंचाई और हवा की गति कितनी है?', query: 'अभी लहरों की ऊंचाई और हवा की गति कितनी है?' },
      { id: 'cyclone', label: 'क्या कोई चक्रवात या तूफान की चेतावनी है?', query: 'क्या अभी कोई चक्रवात या तूफान की चेतावनी है?' },
      { id: 'harbour', label: 'सबसे नजदीकी सुरक्षित बंदरगाह कहाँ है?', query: 'सबसे नजदीकी सुरक्षित बंदरगाह कहाँ है और किस दिशा में जाएं?' },
      { id: 'emergency', label: 'तटरक्षक आपातकालीन मदद', query: 'समुद्र में आपातकालीन मदद चाहिए, किसे कॉल करें और क्या करें?' },
    ],
  },
  kn: {
    micTooShort: 'ದಯವಿಟ್ಟು ಕನಿಷ್ಠ 1 ಸೆಕೆಂಡ್ ಸ್ಪಷ್ಟವಾಗಿ ಮಾತನಾಡಿ.',
    listenBtn: 'ಕೇಳಿ',
    stopBtn: 'ನಿಲ್ಲಿಸಿ',
    youAskedLabel: 'ನಿಮ್ಮ ಪ್ರಶ್ನೆ',
    activeSitePrefix: 'ಹತ್ತಿರದ ಬಂದರು',
    sosLinkLabel: 'ತುರ್ತು SOS ಪುಟ ತೆರೆಯಿರಿ',
    prompts: [
      { id: 'safeGo', label: 'ಇಂದು ಮೀನುಗಾರಿಕೆಗೆ ಹೋಗುವುದು ಸುರಕ್ಷಿತವೇ?', query: 'ಇಂದು ಮೀನುಗಾರಿಕೆಗೆ ಹೋಗುವುದು ಸುರಕ್ಷಿತವೇ?' },
      { id: 'waveWind', label: 'ಅಲೆಗಳ ಎತ್ತರ ಮತ್ತು ಗಾಳಿಯ ವೇಗ ಎಷ್ಟಿದೆ?', query: 'ಈಗ ಅಲೆಗಳ ಎತ್ತರ ಮತ್ತು ಗಾಳಿಯ ವೇಗ ಎಷ್ಟಿದೆ?' },
      { id: 'cyclone', label: 'ಚಂಡಮಾರುತ ಅಥವಾ ಬಿರುಗಾಳಿ ಎಚ್ಚರಿಕೆ ಇದೆಯೇ?', query: 'ಯಾವುದೇ ಚಂಡಮಾರುತ ಅಥವಾ ಬಿರುಗಾಳಿ ಎಚ್ಚರಿಕೆ ಇದೆಯೇ?' },
      { id: 'harbour', label: 'ಹತ್ತಿರದ ಸುರಕ್ಷಿತ ಬಂದರು ಎಲ್ಲಿದೆ?', query: 'ಅತ್ಯಂತ ಹತ್ತಿರದ ಸುರಕ್ಷಿತ ಬಂದರು ಎಲ್ಲಿದೆ ಮತ್ತು ಯಾವ ದಿಕ್ಕಿಗೆ ಸಾಗಬೇಕು?' },
      { id: 'emergency', label: 'ಕರಾವಳಿ ಕಾವಲು ಪಡೆ ತುರ್ತು ಸಹಾಯ', query: 'ಸಮುದ್ರದಲ್ಲಿ ತುರ್ತು ಸಹಾಯ ಬೇಕು, ಯಾರಿಗೆ ಕರೆ ಮಾಡಬೇಕು?' },
    ],
  },
  ml: {
    micTooShort: 'ദയവായി കുറഞ്ഞത് 1 സെക്കൻഡ് വ്യക്തമായി സംസാരിക്കുക.',
    listenBtn: 'കേൾക്കുക',
    stopBtn: 'നിർത്തുക',
    youAskedLabel: 'നിങ്ങളുടെ ചോദ്യം',
    activeSitePrefix: 'അടുത്തുള്ള ഹാർബർ',
    sosLinkLabel: 'അടിയന്തര SOS പേജ് തുറക്കുക',
    prompts: [
      { id: 'safeGo', label: 'ഇന്ന് മീൻപിടിക്കാൻ പോകുന്നത് സുരക്ഷിതമാണോ?', query: 'ഇന്ന് മീൻപിടിക്കാൻ പോകുന്നത് സുരക്ഷിതമാണോ?' },
      { id: 'waveWind', label: 'തിരമാലയുടെ ഉയരവും കാറ്റിന്റെ വേഗതയും എത്രയാണ്?', query: 'ഇപ്പോൾ തിരമാലയുടെ ഉയരവും കാറ്റിന്റെ വേഗതയും എത്രയാണ്?' },
      { id: 'cyclone', label: 'ചുഴലിക്കാറ്റ് മുന്നറിയിപ്പ് ഉണ്ടോ?', query: 'ഇപ്പോൾ ചുഴലിക്കാറ്റോ കൊടുങ്കാറ്റോ മുന്നറിയിപ്പ് ഉണ്ടോ?' },
      { id: 'harbour', label: 'ഏറ്റവും അടുത്തുള്ള സുരക്ഷിത ഹാർബർ എവിടെയാണ്?', query: 'ഏറ്റവും അടുത്തുള്ള സുരക്ഷിത ഹാർബർ എവിടെയാണ്, ഏത് ദിശയിലേക്ക് പോകണം?' },
      { id: 'emergency', label: 'അടിയന്തര കോസ്റ്റ് ഗാർഡ് സഹായം', query: 'കടലിൽ അടിയന്തര സഹായം വേണം, ആരെ വിളിക്കണം?' },
    ],
  },
  ta: {
    micTooShort: 'தயவுசெய்து குறைந்தது 1 வினாடி தெளிவாகப் பேசவும்.',
    listenBtn: 'கேளுங்கள்',
    stopBtn: 'நிறுத்து',
    youAskedLabel: 'உங்கள் கேள்வி',
    activeSitePrefix: 'அருகிலுள்ள துறைமுகம்',
    sosLinkLabel: 'அவசர SOS பக்கம் திறக்கவும்',
    prompts: [
      { id: 'safeGo', label: 'இன்று மீன்பிடிக்கச் செல்வது பாதுகாப்பானதா?', query: 'இன்று மீன்பிடிக்கச் செல்வது பாதுகாப்பானதா?' },
      { id: 'waveWind', label: 'அலை உயரம் மற்றும் காற்றின் வேகம் என்ன?', query: 'தற்போது அலை உயரம் மற்றும் காற்றின் வேகம் எவ்வளவு உள்ளது?' },
      { id: 'cyclone', label: 'புயல் அல்லது சூறாவளி எச்சரிக்கை உள்ளதா?', query: 'தற்போது புயல் அல்லது சூறாவளி எச்சரிக்கை உள்ளதா?' },
      { id: 'harbour', label: 'அருகிலுள்ள பாதுகாப்பான துறைமுகம் எங்கே?', query: 'மிக அருகிலுள்ள பாதுகாப்பான துறைமுகம் எங்கே உள்ளது?' },
      { id: 'emergency', label: 'கடலோர காவல்படை அவசர உதவி', query: 'கடலில் அவசர உதவி தேவை, யாரை அழைப்பது மற்றும் என்ன செய்வது?' },
    ],
  },
};

export const VOICE_GUIDE_COPY: Record<AppLanguage, VoiceGuideUiCopy> = {
  ...BASE_VOICE_GUIDE_COPY,
  kok: {
    micTooShort: 'कृपा करून उणेंच 1 सेकंद स्पश्ट उलोयात.',
    listenBtn: 'आयकात',
    stopBtn: 'थांबयात',
    youAskedLabel: 'तुमचो प्रस्न',
    activeSitePrefix: 'लागींचें बंदर',
    sosLinkLabel: 'ताकडीचें SOS पान उगडात',
    prompts: [
      { id: 'safeGo', label: 'आयज नुस्तें मारपाक वचप सुरक्षित आसा?', query: 'आयज नुस्तें मारपाक वचप सुरक्षित आसा?' },
      { id: 'waveWind', label: 'ल्हारांची उंचाय आनी वाऱ्याचो वेग कितलो आसा?', query: 'ल्हारांची उंचाय आनी वाऱ्याचो वेग कितलो आसा?' },
      { id: 'cyclone', label: 'चक्रीवादळ वा तुफानाची शिटकावणी आसा?', query: 'खंयचीय चक्रीवादळ वा तुफानाची शिटकावणी आसा?' },
      { id: 'harbour', label: 'सगळ्यांत लागींचें सुरक्षित बंदर खंय आसा?', query: 'सगळ्यांत लागींचें सुरक्षित बंदर खंय आसा?' },
      { id: 'emergency', label: 'तटरक्षक दल ताकडीची मदत', query: 'दर्यांत ताकडीची मदत जाय, कोणाक फोन करचो?' },
    ],
  },
  tulu: {
    micTooShort: 'ದಯಮಲ್ತ್ ಕಮ್ಮಿ ಪಂಡ 1 ಸೆಕೆಂಡ್ ಸ್ಪಷ್ಟವಾದ್ ಪಾತೆರುಲೆ.',
    listenBtn: 'ಕೇಣುಲೆ',
    stopBtn: 'ಉಂತಾಲೆ',
    youAskedLabel: 'ಈರೆನ ಪ್ರಶ್ನೆ',
    activeSitePrefix: 'ಕೈತಲ್ದ ಬಂದರು',
    sosLinkLabel: 'ತುರ್ತು SOS ಪುಟ ದೆಪ್ಪುಲೆ',
    prompts: [
      { id: 'safeGo', label: 'ಇನಿ ಮೀನ್ ಪತ್ತರೆ ಪೋಪುನ ಸುರಕ್ಷಿತನಾ?', query: 'ಇನಿ ಮೀನ್ ಪತ್ತರೆ ಪೋಪುನ ಸುರಕ್ಷಿತನಾ?' },
      { id: 'waveWind', label: 'ಅಲೆದ ಎತ್ತರ ಬೊಕ್ಕ ಗಾಳಿದ ವೇಗ ಏತ್ ಉಂಡು?', query: 'ಅಲೆದ ಎತ್ತರ ಬೊಕ್ಕ ಗಾಳಿದ ವೇಗ ಏತ್ ಉಂಡು?' },
      { id: 'cyclone', label: 'ಚಂಡಮಾರುತ ಅತ್ತಂಡ ಬಿರುಗಾಳಿ ಎಚ್ಚರಿಕೆ ಉಂಡಾ?', query: 'ಚಂಡಮಾರುತ ಅತ್ತಂಡ ಬಿರುಗಾಳಿ ಎಚ್ಚರಿಕೆ ಉಂಡಾ?' },
      { id: 'harbour', label: 'ಮಸ್ತ್ ಕೈತಲ್ದ ಸುರಕ್ಷಿತ ಬಂದರು ಓಡೆ ಉಂಡು?', query: 'ಮಸ್ತ್ ಕೈತಲ್ದ ಸುರಕ್ಷಿತ ಬಂದರು ಓಡೆ ಉಂಡು?' },
      { id: 'emergency', label: 'ಕರಾವಳಿ ಕಾವಲು ಪಡೆ ತುರ್ತು ಸಹಾಯ', query: 'ಕಡಲ್‌ಡ್ ತುರ್ತು ಸಹಾಯ ಬೋಡು, ಏರೆಗ್ ಕಾಲ್ ಮಲ್ಪೊಡು?' },
    ],
  },
};
