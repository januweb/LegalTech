export const INITIAL_COMPLAINT_FORM = {
  title: "",
  description: "",
  category: "",
  language: "en",
  incident_date: "",
  incident_location: "",
  complainant_name: "",
  complainant_phone: "",
  opposite_party_name: "",
  opposite_party_address: "",
  witnesses_exist: null,
  witness_details: "",
  evidence_types: [],
  supporting_documents_exist: null,
  contacted_opposite_party: null,
  opposite_party_response: "",
  information_confirmed: false,
};

export const COMPLAINT_CATEGORIES = [
  ["consumer", "Consumer"],
  ["employment", "Employment"],
  ["property", "Property"],
  ["family", "Family"],
  ["criminal", "Criminal"],
  ["civil", "Civil"],
  ["cybercrime", "Cybercrime"],
  ["other", "Other"],
];

export const EVIDENCE_TYPES = [
  ["bills_receipts", "Bills / receipts"],
  ["messages", "Messages"],
  ["photos", "Photos"],
  ["videos", "Videos"],
  ["agreements", "Agreements"],
  ["other", "Other"],
];

export const COMPLAINT_COPY = {
  en: {
    steps: ["Complaint details", "People & parties", "Evidence", "Legal review", "Generate & submit"],
    complaintDetails: "Complaint details", detailsHelp: "Provide the main facts. Incident date and location are optional.",
    title: "Complaint title", titlePlaceholder: "A short title for your matter", category: "Complaint category",
    chooseCategory: "Select a category", description: "Complaint description",
    descriptionPlaceholder: "Describe the events, when they happened and what outcome you are seeking.",
    incidentDate: "Date of incident", optional: "optional", location: "Location of incident",
    complaintLanguage: "Complaint language", parties: "People & parties",
    partiesHelp: "Enter names and contact details you know. Do not guess missing information.",
    complainant: "Complainant name", phone: "Complainant contact number", oppositeParty: "Opposite party name",
    oppositeAddress: "Opposite party contact / address", witnesses: "Do witnesses exist?", witnessDetails: "Witness details",
    yesNo: "Select yes or no", yes: "Yes", no: "No", evidence: "Evidence", evidenceHelp: "Choose evidence types and securely attach supporting documents.",
    evidenceTypes: "Evidence types", supportingDocs: "Do supporting documents exist?",
    chooseFiles: "Choose evidence files", uploading: "Uploading…", fileHelp: "PDF, JPG, PNG, WEBP, MP4, WEBM or TXT. Up to 10 files total; 15 MB per file.",
    remove: "Remove", contacted: "Have you contacted the opposite party?", response: "What response did they give?",
    review: "Legal review", reviewHelp: "Review the information, extracted facts and AI suggestions separately.",
    providedInfo: "Information you provided", retryReview: "Run / retry review", reviewing: "Reviewing…",
    generateSubmit: "Generate & submit", finalHelp: "Review your final complaint and supporting documents.",
    confirmation: "I reviewed the information above and confirm that it reflects what I intend to submit.",
    generatePdf: "Generate PDF preview", regeneratePdf: "Regenerate final PDF", generatingPdf: "Generating PDF…",
    downloadPdf: "Download PDF", submit: "Submit Complaint", submitting: "Submitting…", back: "Back", continue: "Continue",
    reviewFailure: "Legal review could not be completed.",
    reviewLoading: "Preparing AI suggestions and a legal-information summary...",
    reviewTimeout: "Legal research is taking longer than expected. Retry the review.",
    witnessPlaceholder: "Names or relevant details you know",
    englishOnlyHelp: "Enter every form value in English.",
    englishOnlyError: "Enter form values in English.",
    uploadCount: "No more than 10 evidence files may be attached.",
    uploadSize: "Each evidence file must be 15 MB or smaller.",
    uploadType: "Choose PDF, JPG, PNG, WEBP, MP4, WEBM or TXT files.",
  },
  hi: {
    steps: ["शिकायत का विवरण", "लोग और पक्ष", "साक्ष्य", "कानूनी समीक्षा", "तैयार करें और जमा करें"],
    complaintDetails: "शिकायत का विवरण", detailsHelp: "मुख्य तथ्य दें। घटना की तारीख और स्थान वैकल्पिक हैं।",
    title: "शिकायत का शीर्षक", titlePlaceholder: "मामले का छोटा शीर्षक", category: "शिकायत की श्रेणी",
    chooseCategory: "श्रेणी चुनें", description: "शिकायत का विवरण",
    descriptionPlaceholder: "घटनाएँ, उनका समय और आप क्या परिणाम चाहते हैं, बताएँ।",
    incidentDate: "घटना की तारीख", optional: "वैकल्पिक", location: "घटना का स्थान",
    complaintLanguage: "शिकायत की भाषा", parties: "लोग और पक्ष",
    partiesHelp: "ज्ञात नाम और संपर्क विवरण दें। अज्ञात जानकारी का अनुमान न लगाएँ।",
    complainant: "शिकायतकर्ता का नाम", phone: "शिकायतकर्ता का संपर्क नंबर", oppositeParty: "विपक्षी पक्ष का नाम",
    oppositeAddress: "विपक्षी पक्ष का संपर्क / पता", witnesses: "क्या कोई गवाह है?", witnessDetails: "गवाह का विवरण",
    yesNo: "हाँ या नहीं चुनें", yes: "हाँ", no: "नहीं", evidence: "साक्ष्य", evidenceHelp: "साक्ष्य के प्रकार चुनें और सहायक दस्तावेज़ सुरक्षित रूप से जोड़ें।",
    evidenceTypes: "साक्ष्य के प्रकार", supportingDocs: "क्या सहायक दस्तावेज़ हैं?",
    chooseFiles: "साक्ष्य फ़ाइलें चुनें", uploading: "अपलोड हो रहा है…", fileHelp: "PDF, JPG, PNG, WEBP, MP4, WEBM या TXT। अधिकतम 10 फ़ाइलें; प्रत्येक 15 MB तक।",
    remove: "हटाएँ", contacted: "क्या आपने विपक्षी पक्ष से संपर्क किया?", response: "उन्होंने क्या जवाब दिया?",
    review: "कानूनी समीक्षा", reviewHelp: "दर्ज जानकारी, निकाले गए तथ्यों और AI सुझावों की अलग-अलग समीक्षा करें।",
    providedInfo: "आपके द्वारा दी गई जानकारी", retryReview: "समीक्षा करें / फिर से प्रयास करें", reviewing: "समीक्षा हो रही है…",
    generateSubmit: "तैयार करें और जमा करें", finalHelp: "अंतिम शिकायत और सहायक दस्तावेज़ जाँचें।",
    confirmation: "मैंने ऊपर दी जानकारी की समीक्षा की है और यह मेरे इच्छित विवरण को दर्शाती है।",
    generatePdf: "PDF पूर्वावलोकन बनाएँ", regeneratePdf: "अंतिम PDF फिर बनाएँ", generatingPdf: "PDF बन रही है…",
    downloadPdf: "PDF डाउनलोड करें", submit: "शिकायत जमा करें", submitting: "जमा हो रही है…", back: "वापस", continue: "आगे बढ़ें",
    reviewFailure: "कानूनी समीक्षा पूरी नहीं हो सकी।",
    reviewLoading: "AI सुझाव और कानूनी जानकारी का सारांश तैयार हो रहा है।",
    reviewTimeout: "कानूनी शोध में अपेक्षा से अधिक समय लग रहा है। समीक्षा फिर से करें।",
    witnessPlaceholder: "ज्ञात नाम या संबंधित विवरण",
    englishOnlyHelp: "सभी फ़ॉर्म विवरण अंग्रेज़ी में दर्ज करें।",
    englishOnlyError: "फ़ॉर्म विवरण अंग्रेज़ी में दर्ज करें।",
    uploadCount: "अधिकतम 10 साक्ष्य फ़ाइलें जोड़ी जा सकती हैं।", uploadSize: "हर फ़ाइल 15 MB या उससे कम होनी चाहिए।",
    uploadType: "PDF, JPG, PNG, WEBP, MP4, WEBM या TXT फ़ाइल चुनें।",
  },
  kn: {
    steps: ["ದೂರಿನ ವಿವರಗಳು", "ವ್ಯಕ್ತಿಗಳು ಮತ್ತು ಪಕ್ಷಗಳು", "ಸಾಕ್ಷ್ಯ", "ಕಾನೂನು ಪರಿಶೀಲನೆ", "ರಚಿಸಿ ಮತ್ತು ಸಲ್ಲಿಸಿ"],
    complaintDetails: "ದೂರಿನ ವಿವರಗಳು", detailsHelp: "ಮುಖ್ಯ ಸಂಗತಿಗಳನ್ನು ನೀಡಿ. ಘಟನೆಯ ದಿನಾಂಕ ಮತ್ತು ಸ್ಥಳ ಐಚ್ಛಿಕ.",
    title: "ದೂರಿನ ಶೀರ್ಷಿಕೆ", titlePlaceholder: "ಪ್ರಕರಣದ ಚಿಕ್ಕ ಶೀರ್ಷಿಕೆ", category: "ದೂರಿನ ವರ್ಗ",
    chooseCategory: "ವರ್ಗವನ್ನು ಆಯ್ಕೆಮಾಡಿ", description: "ದೂರಿನ ವಿವರಣೆ",
    descriptionPlaceholder: "ಏನು ನಡೆಯಿತು, ಯಾವಾಗ ನಡೆಯಿತು ಮತ್ತು ನೀವು ಬಯಸುವ ಫಲಿತಾಂಶವನ್ನು ವಿವರಿಸಿ.",
    incidentDate: "ಘಟನೆಯ ದಿನಾಂಕ", optional: "ಐಚ್ಛಿಕ", location: "ಘಟನೆಯ ಸ್ಥಳ",
    complaintLanguage: "ದೂರಿನ ಭಾಷೆ", parties: "ವ್ಯಕ್ತಿಗಳು ಮತ್ತು ಪಕ್ಷಗಳು",
    partiesHelp: "ತಿಳಿದಿರುವ ಹೆಸರು ಮತ್ತು ಸಂಪರ್ಕ ವಿವರಗಳನ್ನು ನೀಡಿ. ತಿಳಿಯದ ಮಾಹಿತಿಯನ್ನು ಊಹಿಸಬೇಡಿ.",
    complainant: "ದೂರುದಾರರ ಹೆಸರು", phone: "ದೂರುದಾರರ ಸಂಪರ್ಕ ಸಂಖ್ಯೆ", oppositeParty: "ವಿರುದ್ಧ ಪಕ್ಷದ ಹೆಸರು",
    oppositeAddress: "ವಿರುದ್ಧ ಪಕ್ಷದ ಸಂಪರ್ಕ / ವಿಳಾಸ", witnesses: "ಸಾಕ್ಷಿಗಳಿದ್ದಾರೆಯೇ?", witnessDetails: "ಸಾಕ್ಷಿಗಳ ವಿವರಗಳು",
    yesNo: "ಹೌದು ಅಥವಾ ಇಲ್ಲ ಆಯ್ಕೆಮಾಡಿ", yes: "ಹೌದು", no: "ಇಲ್ಲ", evidence: "ಸಾಕ್ಷ್ಯ", evidenceHelp: "ಸಾಕ್ಷ್ಯದ ಪ್ರಕಾರಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ ಮತ್ತು ದಾಖಲೆಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಸೇರಿಸಿ.",
    evidenceTypes: "ಸಾಕ್ಷ್ಯದ ಪ್ರಕಾರಗಳು", supportingDocs: "ಪೋಷಕ ದಾಖಲೆಗಳಿವೆಯೇ?",
    chooseFiles: "ಸಾಕ್ಷ್ಯ ಫೈಲ್‌ಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ", uploading: "ಅಪ್‌ಲೋಡ್ ಆಗುತ್ತಿದೆ…", fileHelp: "PDF, JPG, PNG, WEBP, MP4, WEBM ಅಥವಾ TXT. ಒಟ್ಟು 10 ಫೈಲ್‌ಗಳು; ಪ್ರತಿ ಫೈಲ್ 15 MB ವರೆಗೆ.",
    remove: "ತೆಗೆದುಹಾಕಿ", contacted: "ವಿರುದ್ಧ ಪಕ್ಷವನ್ನು ಸಂಪರ್ಕಿಸಿದ್ದೀರಾ?", response: "ಅವರು ಏನು ಪ್ರತಿಕ್ರಿಯಿಸಿದರು?",
    review: "ಕಾನೂನು ಪರಿಶೀಲನೆ", reviewHelp: "ಸಂಗ್ರಹಿಸಿದ ಮಾಹಿತಿ, ಹೊರತೆಗೆದ ಸಂಗತಿಗಳು ಮತ್ತು AI ಸಲಹೆಗಳನ್ನು ಪ್ರತ್ಯೇಕವಾಗಿ ಪರಿಶೀಲಿಸಿ.",
    providedInfo: "ನೀವು ನೀಡಿದ ಮಾಹಿತಿ", retryReview: "ಪರಿಶೀಲಿಸಿ / ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ", reviewing: "ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ…",
    generateSubmit: "ರಚಿಸಿ ಮತ್ತು ಸಲ್ಲಿಸಿ", finalHelp: "ಅಂತಿಮ ದೂರನ್ನು ಮತ್ತು ಪೋಷಕ ದಾಖಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.",
    confirmation: "ಮೇಲಿನ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿದ್ದೇನೆ ಮತ್ತು ಅದು ನಾನು ಸಲ್ಲಿಸಲು ಉದ್ದೇಶಿಸಿದ ವಿವರಗಳನ್ನು ಪ್ರತಿಬಿಂಬಿಸುತ್ತದೆ.",
    generatePdf: "PDF ಪೂರ್ವವೀಕ್ಷಣೆ ರಚಿಸಿ", regeneratePdf: "ಅಂತಿಮ PDF ಮರುರಚಿಸಿ", generatingPdf: "PDF ರಚಿಸಲಾಗುತ್ತಿದೆ…",
    downloadPdf: "PDF ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ", submit: "ದೂರನ್ನು ಸಲ್ಲಿಸಿ", submitting: "ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ…", back: "ಹಿಂದೆ", continue: "ಮುಂದುವರಿಸಿ",
    reviewFailure: "ಕಾನೂನು ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಳ್ಳಲಿಲ್ಲ.",
    reviewLoading: "AI ಸಲಹೆಗಳು ಮತ್ತು ಕಾನೂನು ಮಾಹಿತಿ ಸಾರಾಂಶ ಸಿದ್ಧಪಡಿಸಲಾಗುತ್ತಿದೆ.",
    reviewTimeout: "ಕಾನೂನು ಸಂಶೋಧನೆಗೆ ನಿರೀಕ್ಷೆಗಿಂತ ಹೆಚ್ಚು ಸಮಯ ಬೇಕಾಗಿದೆ. ಪರಿಶೀಲನೆಯನ್ನು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    witnessPlaceholder: "ನಿಮಗೆ ತಿಳಿದಿರುವ ಹೆಸರುಗಳು ಅಥವಾ ಸಂಬಂಧಿತ ವಿವರಗಳು",
    englishOnlyHelp: "ಎಲ್ಲಾ ಫಾರ್ಮ್ ಮೌಲ್ಯಗಳನ್ನು ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ನಮೂದಿಸಿ.",
    englishOnlyError: "ಫಾರ್ಮ್ ಮೌಲ್ಯಗಳನ್ನು ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ನಮೂದಿಸಿ.",
    uploadCount: "ಗರಿಷ್ಠ 10 ಸಾಕ್ಷ್ಯ ಫೈಲ್‌ಗಳನ್ನು ಸೇರಿಸಬಹುದು.", uploadSize: "ಪ್ರತಿ ಫೈಲ್ 15 MB ಅಥವಾ ಕಡಿಮೆ ಇರಬೇಕು.",
    uploadType: "PDF, JPG, PNG, WEBP, MP4, WEBM ಅಥವಾ TXT ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ.",
  },
  ta: {
    steps: ["புகார் விவரங்கள்", "நபர்கள் மற்றும் தரப்புகள்", "ஆதாரம்", "சட்ட ஆய்வு", "உருவாக்கி சமர்ப்பிக்கவும்"],
    complaintDetails: "புகார் விவரங்கள்", detailsHelp: "முக்கிய உண்மைகளைத் தரவும். சம்பவத் தேதி மற்றும் இடம் விருப்பத்தேர்வு.",
    title: "புகார் தலைப்பு", titlePlaceholder: "வழக்கிற்கான சுருக்கமான தலைப்பு", category: "புகார் வகை",
    chooseCategory: "வகையைத் தேர்ந்தெடுக்கவும்", description: "புகார் விவரம்",
    descriptionPlaceholder: "நிகழ்வுகள், நடந்த நேரம் மற்றும் நீங்கள் விரும்பும் முடிவை விவரிக்கவும்.",
    incidentDate: "சம்பவத் தேதி", optional: "விருப்பத்தேர்வு", location: "சம்பவ இடம்",
    complaintLanguage: "புகார் மொழி", parties: "நபர்கள் மற்றும் தரப்புகள்",
    partiesHelp: "உங்களுக்குத் தெரிந்த பெயர்கள் மற்றும் தொடர்பு விவரங்களைத் தரவும். தெரியாததை ஊகிக்க வேண்டாம்.",
    complainant: "புகார்தாரர் பெயர்", phone: "புகார்தாரர் தொடர்பு எண்", oppositeParty: "எதிர்தரப்பு பெயர்",
    oppositeAddress: "எதிர்தரப்பு தொடர்பு / முகவரி", witnesses: "சாட்சிகள் உள்ளனரா?", witnessDetails: "சாட்சி விவரங்கள்",
    yesNo: "ஆம் அல்லது இல்லை என்பதைத் தேர்ந்தெடுக்கவும்", yes: "ஆம்", no: "இல்லை", evidence: "ஆதாரம்", evidenceHelp: "ஆதார வகைகளைத் தேர்ந்தெடுத்து துணை ஆவணங்களைப் பாதுகாப்பாக இணைக்கவும்.",
    evidenceTypes: "ஆதார வகைகள்", supportingDocs: "துணை ஆவணங்கள் உள்ளனவா?",
    chooseFiles: "ஆதாரக் கோப்புகளைத் தேர்ந்தெடுக்கவும்", uploading: "பதிவேற்றப்படுகிறது…", fileHelp: "PDF, JPG, PNG, WEBP, MP4, WEBM அல்லது TXT. மொத்தம் 10 கோப்புகள்; ஒவ்வொன்றும் 15 MB வரை.",
    remove: "நீக்கு", contacted: "எதிர்தரப்பைத் தொடர்புகொண்டீர்களா?", response: "அவர்கள் என்ன பதிலளித்தார்கள்?",
    review: "சட்ட ஆய்வு", reviewHelp: "சேகரித்த தகவல், பிரித்தெடுக்கப்பட்ட உண்மைகள் மற்றும் AI பரிந்துரைகளைத் தனித்தனியாக மதிப்பாய்வு செய்யவும்.",
    providedInfo: "நீங்கள் வழங்கிய தகவல்", retryReview: "ஆய்வு செய் / மீண்டும் முயற்சி செய்", reviewing: "ஆய்வு செய்யப்படுகிறது…",
    generateSubmit: "உருவாக்கி சமர்ப்பிக்கவும்", finalHelp: "இறுதி புகாரையும் துணை ஆவணங்களையும் மதிப்பாய்வு செய்யவும்.",
    confirmation: "மேலுள்ள தகவலை மதிப்பாய்வு செய்து, நான் சமர்ப்பிக்க விரும்புவதை அது பிரதிபலிக்கிறது என்பதை உறுதிப்படுத்துகிறேன்.",
    generatePdf: "PDF முன்னோட்டத்தை உருவாக்கு", regeneratePdf: "இறுதி PDF-ஐ மீண்டும் உருவாக்கு", generatingPdf: "PDF உருவாக்கப்படுகிறது…",
    downloadPdf: "PDF பதிவிறக்கு", submit: "புகாரைச் சமர்ப்பி", submitting: "சமர்ப்பிக்கப்படுகிறது…", back: "பின்செல்", continue: "தொடர்க",
    reviewFailure: "சட்ட ஆய்வை முடிக்க முடியவில்லை.",
    reviewLoading: "AI பரிந்துரைகளும் சட்டத் தகவல் சுருக்கமும் தயாராகின்றன.",
    reviewTimeout: "சட்ட ஆய்வு எதிர்பார்த்ததை விட அதிக நேரம் எடுக்கிறது. மீண்டும் முயற்சிக்கவும்.",
    witnessPlaceholder: "உங்களுக்குத் தெரிந்த பெயர்கள் அல்லது தொடர்புடைய விவரங்கள்",
    englishOnlyHelp: "அனைத்து படிவ மதிப்புகளையும் ஆங்கிலத்தில் உள்ளிடவும்.",
    englishOnlyError: "படிவ மதிப்புகளை ஆங்கிலத்தில் உள்ளிடவும்.",
    uploadCount: "அதிகபட்சம் 10 ஆதாரக் கோப்புகளை இணைக்கலாம்.", uploadSize: "ஒவ்வொரு கோப்பும் 15 MB அல்லது குறைவாக இருக்க வேண்டும்.",
    uploadType: "PDF, JPG, PNG, WEBP, MP4, WEBM அல்லது TXT கோப்பைத் தேர்ந்தெடுக்கவும்.",
  },
  te: {
    steps: ["ఫిర్యాదు వివరాలు", "వ్యక్తులు మరియు పక్షాలు", "ఆధారాలు", "న్యాయ సమీక్ష", "తయారు చేసి సమర్పించండి"],
    complaintDetails: "ఫిర్యాదు వివరాలు", detailsHelp: "ప్రధాన వాస్తవాలను నమోదు చేయండి. సంఘటన తేదీ, స్థలం ఐచ్ఛికం.",
    title: "ఫిర్యాదు శీర్షిక", titlePlaceholder: "మీ విషయానికి చిన్న శీర్షిక", category: "ఫిర్యాదు వర్గం",
    chooseCategory: "వర్గాన్ని ఎంచుకోండి", description: "ఫిర్యాదు వివరణ",
    descriptionPlaceholder: "ఏమి జరిగింది, ఎప్పుడు జరిగింది, మీరు కోరుకునే పరిష్కారం వివరించండి.",
    incidentDate: "సంఘటన తేదీ", optional: "ఐచ్ఛికం", location: "సంఘటన స్థలం",
    complaintLanguage: "ఫిర్యాదు భాష", parties: "వ్యక్తులు మరియు పక్షాలు",
    partiesHelp: "మీకు తెలిసిన పేర్లు, సంప్రదింపు వివరాలు నమోదు చేయండి. తెలియని విషయాలను ఊహించవద్దు.",
    complainant: "ఫిర్యాదుదారు పేరు", phone: "ఫిర్యాదుదారు ఫోన్ నంబర్", oppositeParty: "ఎదురుపక్షం పేరు",
    oppositeAddress: "ఎదురుపక్షం సంప్రదింపు / చిరునామా", witnesses: "సాక్షులు ఉన్నారా?", witnessDetails: "సాక్షుల వివరాలు",
    yesNo: "అవును లేదా కాదు ఎంచుకోండి", yes: "అవును", no: "కాదు", evidence: "ఆధారాలు", evidenceHelp: "ఆధారాల రకాలను ఎంచుకుని పత్రాలను సురక్షితంగా జోడించండి.",
    evidenceTypes: "ఆధారాల రకాలు", supportingDocs: "సహాయక పత్రాలు ఉన్నాయా?",
    chooseFiles: "ఆధార ఫైళ్లను ఎంచుకోండి", uploading: "అప్‌లోడ్ అవుతోంది…", fileHelp: "PDF, JPG, PNG, WEBP, MP4, WEBM లేదా TXT. మొత్తం 10 ఫైళ్లు; ఒక్కోటి 15 MB వరకు.",
    remove: "తొలగించు", contacted: "ఎదురుపక్షాన్ని సంప్రదించారా?", response: "వారు ఏమి సమాధానం ఇచ్చారు?",
    review: "న్యాయ సమీక్ష", reviewHelp: "సేకరించిన సమాచారం, వెలికితీసిన వాస్తవాలు మరియు AI సూచనలను విడిగా పరిశీలించండి.",
    providedInfo: "మీరు అందించిన సమాచారం", retryReview: "సమీక్షించండి / మళ్లీ ప్రయత్నించండి", reviewing: "సమీక్షిస్తోంది…",
    generateSubmit: "తయారు చేసి సమర్పించండి", finalHelp: "చివరి ఫిర్యాదు, సహాయక పత్రాలను పరిశీలించండి.",
    confirmation: "పై సమాచారాన్ని పరిశీలించాను; ఇది నేను సమర్పించాలనుకునే వివరాలను ప్రతిబింబిస్తుంది.",
    generatePdf: "PDF ప్రివ్యూ తయారు చేయండి", regeneratePdf: "చివరి PDF మళ్లీ తయారు చేయండి", generatingPdf: "PDF తయారవుతోంది…",
    downloadPdf: "PDF డౌన్‌లోడ్ చేయండి", submit: "ఫిర్యాదు సమర్పించండి", submitting: "సమర్పిస్తోంది…", back: "వెనక్కి", continue: "కొనసాగించండి",
    reviewFailure: "న్యాయ సమీక్ష పూర్తికాలేదు.",
    reviewLoading: "AI సూచనలు మరియు న్యాయ సమాచార సారాంశం సిద్ధమవుతోంది.",
    reviewTimeout: "న్యాయ పరిశోధనకు ఊహించిన దానికంటే ఎక్కువ సమయం పడుతోంది. మళ్లీ ప్రయత్నించండి.",
    witnessPlaceholder: "మీకు తెలిసిన పేర్లు లేదా సంబంధిత వివరాలు",
    englishOnlyHelp: "అన్ని ఫారమ్ విలువలను ఆంగ్లంలో నమోదు చేయండి.",
    englishOnlyError: "ఫారమ్ విలువలను ఆంగ్లంలో నమోదు చేయండి.",
    uploadCount: "గరిష్ఠంగా 10 ఆధార ఫైళ్లను జోడించవచ్చు.", uploadSize: "ప్రతి ఫైల్ 15 MB లేదా తక్కువ ఉండాలి.",
    uploadType: "PDF, JPG, PNG, WEBP, MP4, WEBM లేదా TXT ఫైల్ ఎంచుకోండి.",
  },
};

const COMPLAINT_STATUS_COPY = {
  en: {
    pageEyebrow: "New matter", pageTitle: "File a legal complaint",
    pageDescription: "Complete and review each step. Your details are saved as a private draft",
    draftLoading: "Opening your saved complaint draft…", draftSaving: "Saving draft…", draftSaved: "Draft saved",
    savedPdfMissing: "The saved PDF preview is unavailable. Generate the PDF again before submitting.",
    invalidPdfResponse: "The server did not return a valid complaint PDF. Please try again.",
    submissionSuccess: "Complaint Submitted Successfully!", referenceId: "Complaint Reference ID",
    currentStatus: "Current status", viewCase: "View case", downloadFinalPdf: "Download final PDF",
    registeredNotice: "The complaint is registered. The case ID and current status shown above came from the backend.",
    wizardAria: "Complaint submission steps", attachedDocuments: "Attached documents",
    generatedLabel: "Generated", confirmBeforePdf: "Confirm that you reviewed the information before generating the PDF.",
    pdfGenerated: "PDF generated by the backend. Review the preview before submitting.",
    uploadSuccess: "Evidence file(s) uploaded securely.",
    aiSuggestionsDisclaimer: "Automated extraction and AI content are suggestions for review. Only the information you entered is treated as your reported facts.",
    nlpHeading: "Legal Entity & Fact Extraction",
    suggestedCategories: "Suggested categories",
    aiSuggestionsHeading: "Intake Analysis Suggestions",
    legalSummaryHeading: "Legal Assessment & Statutory Summary",
    legalInformationDisclaimer: "This is general legal information for review, not legal advice or a guarantee of outcome.",
    noNlpResults: "No keywords, entities or categories were returned by the NLP service.",
    originalText: "Original text", correctedText: "Corrected text",
    extractedKeywords: "Extracted keywords", extractedEntities: "Extracted entities",
    noOriginalText: "No original text returned.", noCorrectedText: "No corrected text returned.",
    statusSubmitted: "Submitted", statusUnderReview: "Under review", statusAssigned: "Assigned",
    statusInProgress: "In progress", statusResolved: "Resolved", statusRejected: "Rejected", statusClosed: "Closed",
  },
  hi: {
    pageEyebrow: "नया मामला", pageTitle: "कानूनी शिकायत दर्ज करें",
    pageDescription: "हर चरण पूरा करें और जाँचें। आपकी जानकारी निजी ड्राफ़्ट में सहेजी जाती है; AI सुझाव सत्यापित तथ्य नहीं हैं।",
    draftLoading: "सहेजा गया शिकायत ड्राफ़्ट खोला जा रहा है…", draftSaving: "ड्राफ़्ट सहेजा जा रहा है…", draftSaved: "ड्राफ़्ट सहेजा गया",
    savedPdfMissing: "सहेजा गया PDF पूर्वावलोकन उपलब्ध नहीं है। जमा करने से पहले PDF फिर बनाएँ।",
    invalidPdfResponse: "सर्वर ने मान्य शिकायत PDF नहीं लौटाई। कृपया फिर प्रयास करें।",
    submissionSuccess: "शिकायत सफलतापूर्वक जमा हुई!", referenceId: "शिकायत संदर्भ आईडी",
    currentStatus: "वर्तमान स्थिति", viewCase: "मामला देखें", downloadFinalPdf: "अंतिम PDF डाउनलोड करें",
    registeredNotice: "शिकायत दर्ज हो गई है। ऊपर दिखाया गया केस आईडी और वर्तमान स्थिति बैकएंड से मिले हैं।",
    wizardAria: "शिकायत जमा करने के चरण", attachedDocuments: "संलग्न दस्तावेज़",
    generatedLabel: "बनाया गया", confirmBeforePdf: "PDF बनाने से पहले पुष्टि करें कि आपने जानकारी जाँच ली है।",
    pdfGenerated: "बैकएंड ने PDF बनाया है। जमा करने से पहले पूर्वावलोकन जाँचें।",
    uploadSuccess: "साक्ष्य फ़ाइलें सुरक्षित रूप से अपलोड हुईं।",
    aiSuggestionsDisclaimer: "स्वचालित निष्कर्ष और AI सामग्री समीक्षा के सुझाव हैं। केवल आपके द्वारा दी गई जानकारी को आपके बताए तथ्य माना जाता है।",
    nlpHeading: "स्वचालित NLP निष्कर्ष — अपने विवरण से मिलान करें",
    suggestedCategories: "सुझाई गई श्रेणियाँ",
    aiSuggestionsHeading: "AI द्वारा निकाले गए ड्राफ़्ट सुझाव — सत्यापित तथ्य नहीं",
    legalSummaryHeading: "LLM कानूनी जानकारी सारांश — AI-निर्मित, सत्यापित तथ्य नहीं",
    legalInformationDisclaimer: "यह समीक्षा के लिए सामान्य कानूनी जानकारी है, कानूनी सलाह या परिणाम की गारंटी नहीं।",
    noNlpResults: "NLP सेवा से कोई कीवर्ड, इकाई या श्रेणी नहीं मिली।",
    originalText: "मूल पाठ", correctedText: "सुधारा गया पाठ",
    extractedKeywords: "निकाले गए कीवर्ड", extractedEntities: "निकाली गई इकाइयाँ",
    noOriginalText: "मूल पाठ नहीं मिला।", noCorrectedText: "सुधारा गया पाठ नहीं मिला।",
    statusSubmitted: "जमा हुआ", statusUnderReview: "समीक्षा में", statusAssigned: "सौंपा गया",
    statusInProgress: "प्रगति पर", statusResolved: "समाधान हुआ", statusRejected: "अस्वीकृत", statusClosed: "बंद",
  },
  kn: {
    pageEyebrow: "ಹೊಸ ಪ್ರಕರಣ", pageTitle: "ಕಾನೂನು ದೂರನ್ನು ಸಲ್ಲಿಸಿ",
    pageDescription: "ಪ್ರತಿ ಹಂತವನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ ಪರಿಶೀಲಿಸಿ. ನಿಮ್ಮ ವಿವರಗಳನ್ನು ಖಾಸಗಿ ಕರಡಾಗಿ ಉಳಿಸಲಾಗುತ್ತದೆ; AI ಸಲಹೆಗಳನ್ನು ಪರಿಶೀಲಿತ ಸಂಗತಿಗಳೆಂದು ಪರಿಗಣಿಸುವುದಿಲ್ಲ.",
    draftLoading: "ಉಳಿಸಿದ ದೂರಿನ ಕರಡನ್ನು ತೆರೆಯಲಾಗುತ್ತಿದೆ…", draftSaving: "ಕರಡನ್ನು ಉಳಿಸಲಾಗುತ್ತಿದೆ…", draftSaved: "ಕರಡು ಉಳಿಸಲಾಗಿದೆ",
    savedPdfMissing: "ಉಳಿಸಿದ PDF ಪೂರ್ವವೀಕ್ಷಣೆ ಲಭ್ಯವಿಲ್ಲ. ಸಲ್ಲಿಸುವ ಮೊದಲು PDF ಅನ್ನು ಮತ್ತೆ ರಚಿಸಿ.",
    invalidPdfResponse: "ಸರ್ವರ್ ಮಾನ್ಯವಾದ ದೂರು PDF ಅನ್ನು ಹಿಂತಿರುಗಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    submissionSuccess: "ದೂರು ಯಶಸ್ವಿಯಾಗಿ ಸಲ್ಲಿಸಲಾಗಿದೆ!", referenceId: "ದೂರು ಉಲ್ಲೇಖ ID",
    currentStatus: "ಪ್ರಸ್ತುತ ಸ್ಥಿತಿ", viewCase: "ಪ್ರಕರಣವನ್ನು ನೋಡಿ", downloadFinalPdf: "ಅಂತಿಮ PDF ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ",
    registeredNotice: "ದೂರು ನೋಂದಾಯಿಸಲಾಗಿದೆ. ಮೇಲಿನ ಪ್ರಕರಣದ ID ಮತ್ತು ಪ್ರಸ್ತುತ ಸ್ಥಿತಿಯನ್ನು ಬ್ಯಾಕೆಂಡ್ ದೃಢಪಡಿಸಿದೆ.",
    wizardAria: "ದೂರು ಸಲ್ಲಿಸುವ ಹಂತಗಳು", attachedDocuments: "ಲಗತ್ತಿಸಿದ ದಾಖಲೆಗಳು",
    generatedLabel: "ರಚಿಸಲಾಗಿದೆ", confirmBeforePdf: "PDF ರಚಿಸುವ ಮೊದಲು ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿರುವುದನ್ನು ದೃಢೀಕರಿಸಿ.",
    pdfGenerated: "ಬ್ಯಾಕೆಂಡ್ PDF ರಚಿಸಿದೆ. ಸಲ್ಲಿಸುವ ಮೊದಲು ಪೂರ್ವವೀಕ್ಷಣೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.",
    uploadSuccess: "ಸಾಕ್ಷ್ಯ ಫೈಲ್‌ಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಅಪ್‌ಲೋಡ್ ಮಾಡಲಾಗಿದೆ.",
    aiSuggestionsDisclaimer: "ಸ್ವಯಂಚಾಲಿತ ಹೊರತೆಗೆಯುವಿಕೆ ಮತ್ತು AI ವಿಷಯವು ಪರಿಶೀಲನೆಗಾಗಿ ಸಲಹೆಗಳಾಗಿವೆ. ನೀವು ನಮೂದಿಸಿದ ಮಾಹಿತಿಯನ್ನಷ್ಟೇ ನಿಮ್ಮ ವರದಿಯಾದ ಸಂಗತಿಗಳೆಂದು ಪರಿಗಣಿಸಲಾಗುತ್ತದೆ.",
    nlpHeading: "ಸ್ವಯಂಚಾಲಿತ NLP ಹೊರತೆಗೆಯುವಿಕೆ — ನಿಮ್ಮ ವಿವರಗಳೊಂದಿಗೆ ಪರಿಶೀಲಿಸಿ",
    suggestedCategories: "ಸೂಚಿಸಿದ ವರ್ಗಗಳು",
    aiSuggestionsHeading: "AI ಹೊರತೆಗೆದ ಕರಡು ಸಲಹೆಗಳು — ಪರಿಶೀಲಿತ ಸಂಗತಿಗಳಲ್ಲ",
    legalSummaryHeading: "LLM ಕಾನೂನು ಮಾಹಿತಿ ಸಾರಾಂಶ — AI ರಚಿಸಿದ್ದು, ಪರಿಶೀಲಿತ ಸಂಗತಿಗಳಲ್ಲ",
    legalInformationDisclaimer: "ಇದು ಪರಿಶೀಲನೆಗಾಗಿ ಸಾಮಾನ್ಯ ಕಾನೂನು ಮಾಹಿತಿ; ಕಾನೂನು ಸಲಹೆ ಅಥವಾ ಫಲಿತಾಂಶದ ಭರವಸೆ ಅಲ್ಲ.",
    noNlpResults: "NLP ಸೇವೆಯಿಂದ ಕೀವರ್ಡ್‌ಗಳು, ಅಂಶಗಳು ಅಥವಾ ವರ್ಗಗಳು ಬಂದಿಲ್ಲ.",
    originalText: "ಮೂಲ ಪಠ್ಯ", correctedText: "ಸರಿಪಡಿಸಿದ ಪಠ್ಯ",
    extractedKeywords: "ಹೊರತೆಗೆದ ಕೀವರ್ಡ್‌ಗಳು", extractedEntities: "ಹೊರತೆಗೆದ ಅಂಶಗಳು",
    noOriginalText: "ಮೂಲ ಪಠ್ಯ ಬಂದಿಲ್ಲ.", noCorrectedText: "ಸರಿಪಡಿಸಿದ ಪಠ್ಯ ಬಂದಿಲ್ಲ.",
    statusSubmitted: "ಸಲ್ಲಿಸಲಾಗಿದೆ", statusUnderReview: "ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ", statusAssigned: "ನಿಯೋಜಿಸಲಾಗಿದೆ",
    statusInProgress: "ಪ್ರಗತಿಯಲ್ಲಿದೆ", statusResolved: "ಪರಿಹರಿಸಲಾಗಿದೆ", statusRejected: "ತಿರಸ್ಕರಿಸಲಾಗಿದೆ", statusClosed: "ಮುಚ್ಚಲಾಗಿದೆ",
  },
  ta: {
    pageEyebrow: "புதிய விவகாரம்", pageTitle: "சட்டப் புகாரைத் தாக்கல் செய்யவும்",
    pageDescription: "ஒவ்வொரு படியையும் முடித்து மதிப்பாய்வு செய்யவும். உங்கள் விவரங்கள் தனிப்பட்ட வரைவாகச் சேமிக்கப்படும்; AI பரிந்துரைகள் சரிபார்க்கப்பட்ட உண்மைகளாகக் கருதப்படாது.",
    draftLoading: "சேமித்த புகார் வரைவு திறக்கப்படுகிறது…", draftSaving: "வரைவு சேமிக்கப்படுகிறது…", draftSaved: "வரைவு சேமிக்கப்பட்டது",
    savedPdfMissing: "சேமித்த PDF முன்னோட்டம் கிடைக்கவில்லை. சமர்ப்பிப்பதற்கு முன் PDF-ஐ மீண்டும் உருவாக்கவும்.",
    invalidPdfResponse: "சேவையகம் செல்லுபடியாகும் புகார் PDF-ஐ வழங்கவில்லை. மீண்டும் முயற்சிக்கவும்.",
    submissionSuccess: "புகார் வெற்றிகரமாகச் சமர்ப்பிக்கப்பட்டது!", referenceId: "புகார் குறிப்பு ID",
    currentStatus: "தற்போதைய நிலை", viewCase: "வழக்கைப் பார்க்கவும்", downloadFinalPdf: "இறுதி PDF-ஐப் பதிவிறக்கவும்",
    registeredNotice: "புகார் பதிவு செய்யப்பட்டது. மேலே காட்டப்பட்ட வழக்கு ID மற்றும் நிலை பின்தள அமைப்பிலிருந்து உறுதிப்படுத்தப்பட்டவை.",
    wizardAria: "புகார் சமர்ப்பிப்பு படிகள்", attachedDocuments: "இணைக்கப்பட்ட ஆவணங்கள்",
    generatedLabel: "உருவாக்கப்பட்டது", confirmBeforePdf: "PDF உருவாக்கும் முன் தகவலை மதிப்பாய்வு செய்ததை உறுதிப்படுத்தவும்.",
    pdfGenerated: "பின்தள அமைப்பு PDF-ஐ உருவாக்கியது. சமர்ப்பிப்பதற்கு முன் முன்னோட்டத்தைச் சரிபார்க்கவும்.",
    uploadSuccess: "ஆதாரக் கோப்புகள் பாதுகாப்பாகப் பதிவேற்றப்பட்டன.",
    aiSuggestionsDisclaimer: "தானியங்கி பிரித்தெடுப்பும் AI உள்ளடக்கமும் மதிப்பாய்வுக்கான பரிந்துரைகள். நீங்கள் உள்ளிட்ட தகவல் மட்டுமே நீங்கள் தெரிவித்த உண்மைகளாகக் கருதப்படும்.",
    nlpHeading: "தானியங்கி NLP பிரித்தெடுப்பு — உங்கள் தகவலுடன் சரிபார்க்கவும்",
    suggestedCategories: "பரிந்துரைக்கப்பட்ட வகைகள்",
    aiSuggestionsHeading: "AI பிரித்தெடுத்த வரைவு பரிந்துரைகள் — சரிபார்க்கப்பட்ட உண்மைகள் அல்ல",
    legalSummaryHeading: "LLM சட்டத் தகவல் சுருக்கம் — AI உருவாக்கியது, சரிபார்க்கப்பட்ட உண்மைகள் அல்ல",
    legalInformationDisclaimer: "இது மதிப்பாய்வுக்கான பொதுவான சட்டத் தகவல்; சட்ட ஆலோசனையோ முடிவு உத்தரவாதமோ அல்ல.",
    noNlpResults: "NLP சேவையிலிருந்து முக்கியச்சொற்கள், கூறுகள் அல்லது வகைகள் எதுவும் கிடைக்கவில்லை.",
    originalText: "அசல் உரை", correctedText: "திருத்திய உரை",
    extractedKeywords: "பிரித்தெடுக்கப்பட்ட முக்கியச்சொற்கள்", extractedEntities: "பிரித்தெடுக்கப்பட்ட கூறுகள்",
    noOriginalText: "அசல் உரை கிடைக்கவில்லை.", noCorrectedText: "திருத்திய உரை கிடைக்கவில்லை.",
    statusSubmitted: "சமர்ப்பிக்கப்பட்டது", statusUnderReview: "மதிப்பாய்வில் உள்ளது", statusAssigned: "ஒதுக்கப்பட்டது",
    statusInProgress: "நடைபெறுகிறது", statusResolved: "தீர்க்கப்பட்டது", statusRejected: "நிராகரிக்கப்பட்டது", statusClosed: "மூடப்பட்டது",
  },
  te: {
    pageEyebrow: "కొత్త విషయం", pageTitle: "న్యాయ ఫిర్యాదును దాఖలు చేయండి",
    pageDescription: "ప్రతి దశను పూర్తి చేసి సమీక్షించండి. మీ వివరాలు ప్రైవేట్ డ్రాఫ్ట్‌గా సేవ్ అవుతాయి; AI సూచనలను ధృవీకరించిన వాస్తవాలుగా పరిగణించరు.",
    draftLoading: "సేవ్ చేసిన ఫిర్యాదు డ్రాఫ్ట్ తెరుస్తోంది…", draftSaving: "డ్రాఫ్ట్ సేవ్ చేస్తోంది…", draftSaved: "డ్రాఫ్ట్ సేవ్ అయింది",
    savedPdfMissing: "సేవ్ చేసిన PDF ప్రివ్యూ అందుబాటులో లేదు. సమర్పించే ముందు PDFని మళ్లీ రూపొందించండి.",
    invalidPdfResponse: "సర్వర్ చెల్లుబాటు అయ్యే ఫిర్యాదు PDFని అందించలేదు. దయచేసి మళ్లీ ప్రయత్నించండి.",
    submissionSuccess: "ఫిర్యాదు విజయవంతంగా సమర్పించబడింది!", referenceId: "ఫిర్యాదు సూచన ID",
    currentStatus: "ప్రస్తుత స్థితి", viewCase: "కేసును చూడండి", downloadFinalPdf: "చివరి PDFని డౌన్‌లోడ్ చేయండి",
    registeredNotice: "ఫిర్యాదు నమోదు అయింది. పైన చూపిన కేసు ID, ప్రస్తుత స్థితి బ్యాకెండ్ ద్వారా నిర్ధారించబడ్డాయి.",
    wizardAria: "ఫిర్యాదు సమర్పణ దశలు", attachedDocuments: "జోడించిన పత్రాలు",
    generatedLabel: "రూపొందించబడింది", confirmBeforePdf: "PDF రూపొందించే ముందు సమాచారాన్ని సమీక్షించినట్లు నిర్ధారించండి.",
    pdfGenerated: "బ్యాకెండ్ PDFని రూపొందించింది. సమర్పించే ముందు ప్రివ్యూను పరిశీలించండి.",
    uploadSuccess: "ఆధార ఫైళ్లు సురక్షితంగా అప్‌లోడ్ అయ్యాయి.",
    aiSuggestionsDisclaimer: "ఆటోమేటిక్ వెలికితీత, AI కంటెంట్ సమీక్ష కోసం సూచనలు మాత్రమే. మీరు నమోదు చేసిన సమాచారాన్నే మీరు తెలిపిన వాస్తవాలుగా పరిగణిస్తాం.",
    nlpHeading: "ఆటోమేటిక్ NLP వెలికితీత — మీ సమాచారంతో ధృవీకరించండి",
    suggestedCategories: "సూచించిన వర్గాలు",
    aiSuggestionsHeading: "AI వెలికితీసిన డ్రాఫ్ట్ సూచనలు — ధృవీకరించిన వాస్తవాలు కావు",
    legalSummaryHeading: "LLM న్యాయ సమాచార సారాంశం — AI రూపొందించింది, ధృవీకరించిన వాస్తవాలు కావు",
    legalInformationDisclaimer: "ఇది సమీక్ష కోసం సాధారణ న్యాయ సమాచారం మాత్రమే; న్యాయ సలహా లేదా ఫలితానికి హామీ కాదు.",
    noNlpResults: "NLP సేవ నుంచి కీలకపదాలు, అంశాలు లేదా వర్గాలు ఏవీ తిరిగి రాలేదు.",
    originalText: "అసలు పాఠ్యం", correctedText: "సరిచేసిన పాఠ్యం",
    extractedKeywords: "వెలికితీసిన కీలకపదాలు", extractedEntities: "వెలికితీసిన అంశాలు",
    noOriginalText: "అసలు పాఠ్యం తిరిగి రాలేదు.", noCorrectedText: "సరిచేసిన పాఠ్యం తిరిగి రాలేదు.",
    statusSubmitted: "సమర్పించబడింది", statusUnderReview: "సమీక్షలో ఉంది", statusAssigned: "కేటాయించబడింది",
    statusInProgress: "పురోగతిలో ఉంది", statusResolved: "పరిష్కరించబడింది", statusRejected: "తిరస్కరించబడింది", statusClosed: "మూసివేయబడింది",
  },
};

export function complaintText(language, key) {
  return COMPLAINT_COPY[language]?.[key]
    || COMPLAINT_STATUS_COPY[language]?.[key]
    || COMPLAINT_COPY.en[key]
    || COMPLAINT_STATUS_COPY.en[key]
    || key;
}

const FAILED_REVIEW_STATUSES = new Set(["error", "failed", "pending", "unavailable"]);

export const INITIAL_LEGAL_REVIEW_STATE = {
  requestId: 0,
  phase: "idle",
  result: null,
  error: "",
};

export function normalizeLegalReview(response, previous = {}) {
  if (!response || typeof response !== "object") return null;
  const candidates = [
    response.analysis,
    response.result?.analysis,
    response.result,
    response.final,
    response,
    previous,
  ].filter((candidate) => candidate && typeof candidate === "object");
  const result = candidates.find((candidate) =>
    ["legal_review", "summary_and_findings", "answer"].some(
      (key) => typeof candidate[key] === "string",
    ),
  );
  if (!result) return null;
  const statuses = [
    result.legal_ai_status,
    result.status,
    response.legal_ai_status,
    response.status,
  ].filter((status) => typeof status === "string").map((status) => status.toLowerCase());
  const responseStatuses = [
    response.legal_ai_status,
    response.status,
    response.analysis?.legal_ai_status,
    response.analysis?.status,
  ].filter((status) => typeof status === "string").map((status) => status.toLowerCase());
  const hasSuccessfulFinalStatus = responseStatuses.some(
    (status) => ["available", "success", "complete", "completed"].includes(status),
  );
  if (
    statuses.some((status) => FAILED_REVIEW_STATUSES.has(status))
    || responseStatuses.includes("generating")
    || (statuses.includes("generating") && !hasSuccessfulFinalStatus)
  ) {
    return null;
  }
  const answer = [
    result.legal_review,
    result.summary_and_findings,
    result.answer,
  ].find((candidate) => typeof candidate === "string" && candidate.trim());
  if (!answer) return null;
  const citationSources = [
    result.legal_citations,
    result.citations,
    result.sources,
    response.legal_citations,
    response.citations,
    response.sources,
    previous.legal_citations,
  ].filter(Array.isArray);
  const citations = citationSources.find((items) => items.length > 0)
    || citationSources[0]
    || [];
  return {
    ...previous,
    ...result,
    legal_ai_status: "available",
    legal_review: answer.trim(),
    summary_and_findings: answer.trim(),
    legal_citations: citations,
  };
}

export function isLegalReviewComplete(state) {
  return state?.phase === "completed"
    && Boolean(normalizeLegalReview(state.result?.analysis));
}

export function legalReviewDisplayKey(state) {
  return `${state?.requestId ?? ""}-${state?.result?.analysis?.answerRevision || 0}`;
}

export async function isValidComplaintPdf(pdf, blob) {
  if (
    !pdf
    || typeof pdf.file_name !== "string"
    || !pdf.file_name.trim()
    || !(blob instanceof Blob)
    || blob.type !== "application/pdf"
    || blob.size < 5
  ) {
    return false;
  }
  return (await blob.slice(0, 5).text()) === "%PDF-";
}

export function canContinueComplaintStep(step, reviewState, displayedReviewKey = "") {
  return step !== 3 || (
    isLegalReviewComplete(reviewState)
    && displayedReviewKey === legalReviewDisplayKey(reviewState)
  );
}

function reviewResult(analysis) {
  const visibleAnalysis = { ...analysis };
  delete visibleAnalysis.legal_retrieval_status;
  return {
    status: "success",
    analysis: visibleAnalysis,
    nlp_extraction: visibleAnalysis.nlp_extraction,
    suggested_categories: visibleAnalysis.suggested_categories || [],
  };
}

export function legalReviewReducer(state, action) {
  if (action.type === "reset") {
    return {
      ...INITIAL_LEGAL_REVIEW_STATE,
      requestId: action.requestId,
    };
  }
  if (action.requestId !== state.requestId) {
    if (
      action.requestId < state.requestId
      || !["start", "restore"].includes(action.type)
    ) {
      return state;
    }
  }
  if (state.phase === "completed" && action.type !== "reset" && action.type !== "start") {
    return state;
  }

  switch (action.type) {
    case "restore": {
      const restored = normalizeLegalReview(action.review);
      return restored
        ? {
            requestId: action.requestId,
            phase: "completed",
            result: reviewResult(restored),
            error: "",
          }
        : restoredIncompleteReview(action.review, action.requestId);
    }
    case "start":
      return {
        requestId: action.requestId,
        phase: "streaming",
        result: state.phase === "failed" ? state.result : null,
        error: "",
        retryingAnswer: state.phase === "failed"
          && Boolean(state.result?.analysis?.legal_review),
      };
    case "analysis":
      if (state.phase !== "streaming") return state;
      return {
        ...state,
        result: reviewResult({
          ...action.data,
          legal_review: state.retryingAnswer
            ? state.result?.analysis?.legal_review || ""
            : "",
          legal_citations: state.retryingAnswer
            ? state.result?.analysis?.legal_citations || []
            : [],
        }),
      };
    case "sources":
      if (state.phase !== "streaming" || !state.result) return state;
      return {
        ...state,
        result: {
          ...state.result,
          analysis: {
            ...state.result.analysis,
            ...(Array.isArray(action.data.citations)
              ? { legal_citations: action.data.citations }
              : {}),
          },
        },
      };
    case "delta":
      if (state.phase !== "streaming" || typeof action.data.text !== "string") return state;
      return {
        ...state,
        retryingAnswer: false,
        result: reviewResult({
          ...(state.result?.analysis || {}),
          legal_ai_status: "generating",
          answerRevision: state.retryingAnswer
            ? (state.result?.analysis?.answerRevision || 0) + 1
            : state.result?.analysis?.answerRevision,
          legal_review: state.retryingAnswer
            ? action.data.text
            : `${state.result?.analysis?.legal_review || ""}${action.data.text}`,
        }),
      };
    case "resetAnswer":
      if (state.phase !== "streaming" || typeof action.data.text !== "string") return state;
      return {
        ...state,
        retryingAnswer: false,
        result: reviewResult({
          ...(state.result?.analysis || {}),
          legal_ai_status: "generating",
          answerRevision: (state.result?.analysis?.answerRevision || 0) + 1,
          legal_review: action.data.text,
        }),
      };
    case "complete": {
      if (state.phase !== "streaming") return state;
      const normalized = normalizeLegalReview(
        action.data,
        state.result?.analysis,
      );
      return normalized
        ? {
            requestId: state.requestId,
            phase: "completed",
            result: reviewResult(normalized),
            error: "",
          }
        : {
            ...failedReviewState(state),
            phase: "failed",
            error: action.error,
          };
    }
    case "fail":
      return {
        ...failedReviewState(state),
        phase: "failed",
        error: action.error,
      };
    default:
      return state;
  }
}

function failedReviewState(state) {
  if (!state.result?.analysis) return state;
  return {
    ...state,
    result: reviewResult({
      ...state.result.analysis,
      legal_ai_status: "failed",
    }),
  };
}

function restoredIncompleteReview(review, requestId) {
  const candidates = [
    review?.analysis,
    review?.result?.analysis,
    review?.result,
    review,
  ].filter((candidate) => candidate && typeof candidate === "object");
  const result = candidates.find((candidate) =>
    ["legal_review", "summary_and_findings", "answer", "legal_ai_status"]
      .some((key) => key in candidate),
  );
  if (!result || !FAILED_REVIEW_STATUSES.has(
    String(result.legal_ai_status || result.status || "").toLowerCase(),
  )) {
    return { ...INITIAL_LEGAL_REVIEW_STATE, requestId };
  }
  const answer = [
    result.legal_review,
    result.summary_and_findings,
    result.answer,
  ].find((candidate) => typeof candidate === "string" && candidate.trim()) || "";
  const error = result.legal_ai_error || result.error
    || complaintText("en", "reviewFailure");
  return {
    requestId,
    phase: "failed",
    result: reviewResult({
      ...result,
      legal_ai_status: "failed",
      legal_review: answer,
      summary_and_findings: answer,
    }),
    error,
  };
}

const CATEGORY_LABELS = {
  hi: ["उपभोक्ता", "रोज़गार", "संपत्ति", "परिवार", "आपराधिक", "दीवानी", "साइबर अपराध", "अन्य"],
  kn: ["ಗ್ರಾಹಕ", "ಉದ್ಯೋಗ", "ಆಸ್ತಿ", "ಕುಟುಂಬ", "ಅಪರಾಧ", "ಸಿವಿಲ್", "ಸೈಬರ್ ಅಪರಾಧ", "ಇತರೆ"],
  ta: ["நுகர்வோர்", "வேலைவாய்ப்பு", "சொத்து", "குடும்பம்", "குற்றவியல்", "சிவில்", "சைபர் குற்றம்", "மற்றவை"],
  te: ["వినియోగదారు", "ఉద్యోగం", "ఆస్తి", "కుటుంబం", "నేరం", "సివిల్", "సైబర్ నేరం", "ఇతర"],
};
const EVIDENCE_LABELS = {
  hi: ["बिल / रसीदें", "संदेश", "फ़ोटो", "वीडियो", "समझौते", "अन्य"],
  kn: ["ಬಿಲ್‌ಗಳು / ರಸೀದಿಗಳು", "ಸಂದೇಶಗಳು", "ಫೋಟೋಗಳು", "ವೀಡಿಯೊಗಳು", "ಒಪ್ಪಂದಗಳು", "ಇತರೆ"],
  ta: ["பில்கள் / ரசீதுகள்", "செய்திகள்", "புகைப்படங்கள்", "காணொளிகள்", "ஒப்பந்தங்கள்", "மற்றவை"],
  te: ["బిల్లులు / రసీదులు", "సందేశాలు", "ఫోటోలు", "వీడియోలు", "ఒప్పందాలు", "ఇతర"],
};

export function complaintCategoryLabel(language, value) {
  const index = COMPLAINT_CATEGORIES.findIndex(([key]) => key === value);
  return CATEGORY_LABELS[language]?.[index] || COMPLAINT_CATEGORIES[index]?.[1] || value;
}

export function evidenceTypeLabel(language, value) {
  const index = EVIDENCE_TYPES.findIndex(([key]) => key === value);
  return EVIDENCE_LABELS[language]?.[index] || EVIDENCE_TYPES[index]?.[1] || value;
}

const VALIDATION_COPY = {
  en: {
    title: "Enter a complaint title.", titleLength: "Title must be 250 characters or fewer.",
    category: "Select a complaint category.", description: "Describe what happened.",
    descriptionLength: "Description must be 10,000 characters or fewer.",
    complainant: "Enter the complainant name.", phone: "Enter the complainant contact number.",
    oppositeParty: "Enter the opposite party name.", witnesses: "Indicate whether witnesses exist.",
    witnessDetails: "Enter witness details or change the answer to No.",
    supportingDocs: "Indicate whether supporting documents exist.",
    evidenceTypes: "Select at least one evidence type.", upload: "Upload at least one supporting document.",
    contacted: "Indicate whether you contacted the opposite party.",
    response: "Enter the response or outcome.", review: "Run the legal review before continuing.",
    confirmation: "Confirm that you reviewed the information.", pdf: "Generate the PDF before submitting.",
  },
  hi: {
    title: "शिकायत का शीर्षक दर्ज करें।", titleLength: "शीर्षक 250 अक्षरों से अधिक न हो।",
    category: "शिकायत की श्रेणी चुनें।", description: "क्या हुआ, इसका विवरण दें।",
    descriptionLength: "विवरण 10,000 अक्षरों से अधिक न हो।", complainant: "शिकायतकर्ता का नाम दर्ज करें।",
    phone: "शिकायतकर्ता का संपर्क नंबर दर्ज करें।", oppositeParty: "विपक्षी पक्ष का नाम दर्ज करें।",
    witnesses: "बताएँ कि गवाह हैं या नहीं।", witnessDetails: "गवाह का विवरण दें या उत्तर नहीं करें।",
    supportingDocs: "बताएँ कि सहायक दस्तावेज़ हैं या नहीं।", evidenceTypes: "कम से कम एक साक्ष्य प्रकार चुनें।",
    upload: "कम से कम एक सहायक दस्तावेज़ अपलोड करें।", contacted: "बताएँ कि आपने विपक्षी पक्ष से संपर्क किया या नहीं।",
    response: "उनका जवाब या परिणाम दर्ज करें।", review: "आगे बढ़ने से पहले कानूनी समीक्षा करें।",
    confirmation: "जानकारी की समीक्षा की पुष्टि करें।", pdf: "जमा करने से पहले PDF बनाएँ।",
  },
  kn: {
    title: "ದೂರಿನ ಶೀರ್ಷಿಕೆಯನ್ನು ನಮೂದಿಸಿ.", titleLength: "ಶೀರ್ಷಿಕೆ 250 ಅಕ್ಷರಗಳಿಗಿಂತ ಹೆಚ್ಚಿರಬಾರದು.",
    category: "ದೂರಿನ ವರ್ಗವನ್ನು ಆಯ್ಕೆಮಾಡಿ.", description: "ಏನಾಯಿತು ಎಂಬುದನ್ನು ವಿವರಿಸಿ.",
    descriptionLength: "ವಿವರಣೆ 10,000 ಅಕ್ಷರಗಳಿಗಿಂತ ಹೆಚ್ಚಿರಬಾರದು.", complainant: "ದೂರುದಾರರ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.",
    phone: "ದೂರುದಾರರ ಸಂಪರ್ಕ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.", oppositeParty: "ವಿರುದ್ಧ ಪಕ್ಷದ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.",
    witnesses: "ಸಾಕ್ಷಿಗಳಿದ್ದಾರೆಯೇ ಎಂದು ತಿಳಿಸಿ.", witnessDetails: "ಸಾಕ್ಷಿಗಳ ವಿವರ ನೀಡಿ ಅಥವಾ ಇಲ್ಲ ಎಂದು ಆಯ್ಕೆಮಾಡಿ.",
    supportingDocs: "ಪೋಷಕ ದಾಖಲೆಗಳಿವೆಯೇ ಎಂದು ತಿಳಿಸಿ.", evidenceTypes: "ಕನಿಷ್ಠ ಒಂದು ಸಾಕ್ಷ್ಯದ ಪ್ರಕಾರವನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
    upload: "ಕನಿಷ್ಠ ಒಂದು ಪೋಷಕ ದಾಖಲೆಯನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.", contacted: "ವಿರುದ್ಧ ಪಕ್ಷವನ್ನು ಸಂಪರ್ಕಿಸಿದ್ದೀರಾ ಎಂದು ತಿಳಿಸಿ.",
    response: "ಅವರ ಪ್ರತಿಕ್ರಿಯೆ ಅಥವಾ ಫಲಿತಾಂಶವನ್ನು ನಮೂದಿಸಿ.", review: "ಮುಂದುವರಿಯುವ ಮೊದಲು ಕಾನೂನು ಪರಿಶೀಲನೆ ಮಾಡಿ.",
    confirmation: "ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿರುವುದನ್ನು ದೃಢೀಕರಿಸಿ.", pdf: "ಸಲ್ಲಿಸುವ ಮೊದಲು PDF ರಚಿಸಿ.",
  },
  ta: {
    title: "புகார் தலைப்பை உள்ளிடவும்.", titleLength: "தலைப்பு 250 எழுத்துகளுக்கு மிகாமல் இருக்க வேண்டும்.",
    category: "புகார் வகையைத் தேர்ந்தெடுக்கவும்.", description: "என்ன நடந்தது என்பதை விவரிக்கவும்.",
    descriptionLength: "விவரம் 10,000 எழுத்துகளுக்கு மிகாமல் இருக்க வேண்டும்.", complainant: "புகார்தாரர் பெயரை உள்ளிடவும்.",
    phone: "புகார்தாரர் தொடர்பு எண்ணை உள்ளிடவும்.", oppositeParty: "எதிர்தரப்பு பெயரை உள்ளிடவும்.",
    witnesses: "சாட்சிகள் உள்ளனரா என்பதைத் தெரிவிக்கவும்.", witnessDetails: "சாட்சி விவரங்களை உள்ளிடவும் அல்லது இல்லை எனத் தேர்ந்தெடுக்கவும்.",
    supportingDocs: "துணை ஆவணங்கள் உள்ளனவா என்பதைத் தெரிவிக்கவும்.", evidenceTypes: "குறைந்தது ஒரு ஆதார வகையைத் தேர்ந்தெடுக்கவும்.",
    upload: "குறைந்தது ஒரு துணை ஆவணத்தைப் பதிவேற்றவும்.", contacted: "எதிர்தரப்பைத் தொடர்புகொண்டீர்களா என்பதைத் தெரிவிக்கவும்.",
    response: "அவர்களின் பதில் அல்லது முடிவை உள்ளிடவும்.", review: "தொடர்வதற்கு முன் சட்ட ஆய்வு செய்யவும்.",
    confirmation: "தகவலை மதிப்பாய்வு செய்ததை உறுதிப்படுத்தவும்.", pdf: "சமர்ப்பிப்பதற்கு முன் PDF உருவாக்கவும்.",
  },
  te: {
    title: "ఫిర్యాదు శీర్షికను నమోదు చేయండి.", titleLength: "శీర్షిక 250 అక్షరాలకు మించకూడదు.",
    category: "ఫిర్యాదు వర్గాన్ని ఎంచుకోండి.", description: "ఏమి జరిగిందో వివరించండి.",
    descriptionLength: "వివరణ 10,000 అక్షరాలకు మించకూడదు.", complainant: "ఫిర్యాదుదారు పేరును నమోదు చేయండి.",
    phone: "ఫిర్యాదుదారు ఫోన్ నంబర్ నమోదు చేయండి.", oppositeParty: "ఎదురుపక్షం పేరును నమోదు చేయండి.",
    witnesses: "సాక్షులు ఉన్నారా లేదా తెలియజేయండి.", witnessDetails: "సాక్షుల వివరాలు నమోదు చేయండి లేదా కాదు ఎంచుకోండి.",
    supportingDocs: "సహాయక పత్రాలు ఉన్నాయా తెలియజేయండి.", evidenceTypes: "కనీసం ఒక ఆధార రకాన్ని ఎంచుకోండి.",
    upload: "కనీసం ఒక సహాయక పత్రాన్ని అప్‌లోడ్ చేయండి.", contacted: "ఎదురుపక్షాన్ని సంప్రదించారా తెలియజేయండి.",
    response: "వారి సమాధానం లేదా ఫలితాన్ని నమోదు చేయండి.", review: "కొనసాగించే ముందు న్యాయ సమీక్ష చేయండి.",
    confirmation: "సమాచారాన్ని పరిశీలించినట్లు నిర్ధారించండి.", pdf: "సమర్పించే ముందు PDF తయారు చేయండి.",
  },
};

function validationText(language, key) {
  return VALIDATION_COPY[language]?.[key] || VALIDATION_COPY.en[key];
}

export function validateEvidenceFiles(files, existingCount = 0, language = "en") {
  const selected = Array.from(files || []);
  if (selected.length === 0) return "";
  if (existingCount + selected.length > 10) return complaintText(language, "uploadCount");
  if (selected.some((file) => file.size > 15 * 1024 * 1024)) return complaintText(language, "uploadSize");
  const allowedExtensions = /\.(pdf|jpe?g|png|webp|mp4|webm|txt)$/i;
  if (selected.some((file) => !allowedExtensions.test(file.name || ""))) {
    return complaintText(language, "uploadType");
  }
  return "";
}

export function validateComplaintStep(
  step,
  form,
  evidence = [],
  analysis = null,
  pdfGenerated = false,
  language = "en",
) {
  const checkedFields = step === 0
    ? ["title", "description", "incident_location"]
    : step === 1
      ? ["complainant_name", "complainant_phone", "opposite_party_name", "opposite_party_address", "witness_details"]
      : step === 2
        ? ["opposite_party_response"]
        : ["title", "description", "incident_location", "complainant_name", "complainant_phone", "opposite_party_name", "opposite_party_address", "witness_details", "opposite_party_response"];
  const nonEnglishScript = /[\u0900-\u097f\u0b80-\u0bff\u0c00-\u0c7f\u0c80-\u0cff]/u;
  if (checkedFields.some((key) => nonEnglishScript.test(form[key] || ""))) {
    return complaintText(language, "englishOnlyError");
  }

  if (step === 0) {
    if (!form.title.trim()) return validationText(language, "title");
    if (form.title.trim().length > 250) return validationText(language, "titleLength");
    if (!form.category) return validationText(language, "category");
    if (!form.description.trim()) return validationText(language, "description");
    if (form.description.trim().length > 10000) return validationText(language, "descriptionLength");
    return "";
  }

  if (step === 1) {
    if (!form.complainant_name.trim()) return validationText(language, "complainant");
    if (!form.complainant_phone.trim()) return validationText(language, "phone");
    if (!form.opposite_party_name.trim()) return validationText(language, "oppositeParty");
    if (form.witnesses_exist === null) return validationText(language, "witnesses");
    if (form.witnesses_exist && !form.witness_details.trim()) return validationText(language, "witnessDetails");
    return "";
  }

  if (step === 2) {
    if (form.supporting_documents_exist === null) return validationText(language, "supportingDocs");
    if (form.supporting_documents_exist && !form.evidence_types.length) return validationText(language, "evidenceTypes");
    if (form.supporting_documents_exist && !evidence.length) return validationText(language, "upload");
    if (form.contacted_opposite_party === null) return validationText(language, "contacted");
    if (form.contacted_opposite_party && !form.opposite_party_response.trim()) return validationText(language, "response");
    return "";
  }

  if ((step === 3 || step === 4) && !isLegalReviewComplete(analysis)) {
    return validationText(language, "review");
  }
  if (step === 4) {
    if (!form.information_confirmed) return validationText(language, "confirmation");
    if (!pdfGenerated) return validationText(language, "pdf");
  }
  return "";
}
