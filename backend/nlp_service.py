import re
from functools import lru_cache

import spacy
from spacy.matcher import PhraseMatcher


# --------------------------------------------------
# 1. Load spaCy
# --------------------------------------------------
try:
    nlp = spacy.load("en_core_web_sm")
except OSError:
    nlp = spacy.blank("en")
    nlp.add_pipe("sentencizer")


# --------------------------------------------------
# 2. Common English and informal typing corrections
# --------------------------------------------------
GENERAL_CORRECTIONS = {
    "teh": "the",
    "adn": "and",
    "waht": "what",
    "wich": "which",
    "thier": "their",
    "recieve": "receive",
    "recieved": "received",
    "recieving": "receiving",
    "wierd": "weird",
    "definately": "definitely",
    "definetely": "definitely",
    "seperate": "separate",
    "occured": "occurred",
    "untill": "until",
    "becuase": "because",
    "freind": "friend",
    "enviroment": "environment",
    "goverment": "government",
    "accomodate": "accommodate",
    "neccessary": "necessary",
    "begining": "beginning",
    "langauge": "language",
    "acheive": "achieve",
    "sucess": "success",
    "experiance": "experience",
    "knowlege": "knowledge",
    "buisness": "business",
    "refered": "referred",
    "writting": "writing",
    "studing": "studying",
    "mesage": "message",
    "responce": "response",
    "answear": "answer",
    "throught": "thought",
    "immediatly": "immediately",
    "probaly": "probably",
    "actualy": "actually",
    "finaly": "finally",
    "becoz": "because",
    "bcoz": "because",
    "plz": "please",
    "pls": "please",
    "dont": "don't",
    "doesnt": "doesn't",
    "didnt": "didn't",
    "wont": "won't",
    "cant": "can't",
    "isnt": "isn't",
    "havent": "haven't",
    "hasnt": "hasn't",
    "wasnt": "wasn't",
    "werent": "weren't",
    "emplyer": "employer",
    "employeer": "employer",
    "salry": "salary",
    "sallary": "salary",
    "sallery": "salary",
    "respondding": "responding",
    "payed": "paid",
}


# --------------------------------------------------
# 3. Legal terminology corrections
# --------------------------------------------------
LEGAL_CORRECTIONS = {
    "plaintif": "plaintiff",
    "plantiff": "plaintiff",
    "plantif": "plaintiff",
    "defendent": "defendant",
    "judgemnt": "judgment",
    "judical": "judicial",
    "judicary": "judiciary",
    "litigaton": "litigation",
    "litigantion": "litigation",
    "affadavit": "affidavit",
    "affidavid": "affidavit",
    "testamony": "testimony",
    "evidance": "evidence",
    "evidense": "evidence",
    "wittness": "witness",
    "witnesss": "witness",
    "petiton": "petition",
    "petetion": "petition",
    "petitoner": "petitioner",
    "respondant": "respondent",
    "respondentt": "respondent",
    "jurisidiction": "jurisdiction",
    "juristiction": "jurisdiction",
    "constituton": "constitution",
    "constitutonal": "constitutional",
    "legistlation": "legislation",
    "legistative": "legislative",
    "statutary": "statutory",
    "contrat": "contract",
    "contratual": "contractual",
    "agreemnt": "agreement",
    "breachh": "breach",
    "negligance": "negligence",
    "negligentce": "negligence",
    "defamtion": "defamation",
    "defemation": "defamation",
    "harasment": "harassment",
    "harassement": "harassment",
    "harrasment": "harassment",
    "compainant": "complainant",
    "complainent": "complainant",
    "complent": "complaint",
    "complaince": "compliance",
    "grivance": "grievance",
    "grievences": "grievances",
    "compansation": "compensation",
    "compensationn": "compensation",
    "restitutionn": "restitution",
    "arbitation": "arbitration",
    "arbitrtion": "arbitration",
    "mediater": "mediator",
    "mediationg": "mediating",
    "prosecusion": "prosecution",
    "prosectuion": "prosecution",
    "acquital": "acquittal",
    "acquittel": "acquittal",
    "convicton": "conviction",
    "sentancing": "sentencing",
    "imprisionment": "imprisonment",
    "injuction": "injunction",
    "injuntion": "injunction",
    "subpeona": "subpoena",
    "subpoeana": "subpoena",
    "notarised": "notarized",
    "notarizd": "notarized",
    "indemnaty": "indemnity",
    "indemnityy": "indemnity",
    "liabilty": "liability",
    "liablity": "liability",
    "pladings": "pleadings",
    "pleeding": "pleading",
    "conveyence": "conveyance",
    "successionn": "succession",
    "inheretance": "inheritance",
    "tennacy": "tenancy",
    "evicton": "eviction",
    "tennant": "tenant",
    "landloard": "landlord",
    "defectivee": "defective",
    "consummer": "consumer",
    "fraudd": "fraud",
    "cybercrme": "cybercrime",
    "cybercrimee": "cybercrime",
    "domectic": "domestic",
    "violance": "violence",
    "maintainance": "maintenance",
    "divorse": "divorce",
    "custady": "custody",
    "alimonyy": "alimony",
}

# Legal corrections take precedence if a word occurs in both dictionaries.
COMMON_CORRECTIONS = {
    **GENERAL_CORRECTIONS,
    **LEGAL_CORRECTIONS,
}


# --------------------------------------------------
# 4. Complaint category detection
# --------------------------------------------------
CATEGORY_PHRASES = {
    "employment": [
        "employer",
        "employee",
        "salary",
        "unpaid wages",
        "termination",
        "workplace",
    ],
    "property": [
        "property",
        "landlord",
        "tenant",
        "rent",
        "eviction",
    ],
    "consumer": [
        "refund",
        "defective product",
        "consumer complaint",
    ],
    "cybercrime": [
        "hacking",
        "online fraud",
        "identity theft",
    ],
    "family": [
        "divorce",
        "maintenance",
        "custody",
        "domestic violence",
    ],
    "contract": [
        "contract",
        "agreement",
        "breach of contract",
    ],
    "harassment": [
        "harassment",
        "threat",
        "abuse",
    ],
}

matcher = PhraseMatcher(nlp.vocab, attr="LOWER")

for category, phrases in CATEGORY_PHRASES.items():
    matcher.add(
        category,
        [nlp.make_doc(phrase) for phrase in phrases],
    )


# --------------------------------------------------
# 5. Optional spellchecker
# --------------------------------------------------
@lru_cache(maxsize=1)
def get_spellchecker():
    try:
        from spellchecker import SpellChecker
        return SpellChecker()
    except ImportError:
        return None


# --------------------------------------------------
# 6. Preserve original capitalization
# --------------------------------------------------
def _preserve_case(original, replacement):
    if original.isupper():
        return replacement.upper()

    if original.istitle():
        return replacement.capitalize()

    return replacement


# --------------------------------------------------
# 7. Correct spelling
# --------------------------------------------------
def correct_text(text):
    """
    Correct known English/legal typos and, when installed,
    attempt conservative dictionary-based spelling correction.

    Returns:
        corrected_text, corrections_dictionary
    """
    if not isinstance(text, str):
        raise ValueError("Text must be a string.")

    corrections = {}

    def replace_common(match):
        word = match.group(0)
        normalized_word = word.lower()
        if normalized_word == "statue":
            legal_context = re.search(
                r"\b(?:law|legal|statute|statutory|legislation|section|"
                r"regulation|court|act|petition|claim)\b",
                text,
                flags=re.IGNORECASE,
            )
            if not legal_context:
                return word
            replacement = "statute"
        else:
            replacement = COMMON_CORRECTIONS.get(normalized_word)

        if replacement is None:
            return word

        replacement = _preserve_case(word, replacement)

        if replacement != word:
            corrections[word] = replacement

        return replacement

    corrected = re.sub(
        r"\b[A-Za-z']+\b",
        replace_common,
        text,
    )

    spellchecker = get_spellchecker()

    if spellchecker is None:
        return corrected, corrections

    # Protect words recognized as names, organizations, or places.
    doc = nlp(corrected)

    protected_words = {
        token.text.lower()
        for token in doc
        if token.ent_type_ in {
            "PERSON",
            "ORG",
            "GPE",
            "LOC",
            "FAC",
        }
    }

    def replace_unknown(match):
        word = match.group(0)
        lower = word.lower()

        if (
            len(word) < 5
            or lower in protected_words
            or lower in spellchecker
            or lower.isdigit()
        ):
            return word

        suggestion = spellchecker.correction(lower)

        if (
            not suggestion
            or not suggestion.isalpha()
            or suggestion.lower() == lower
        ):
            return word

        # Reject suggestions whose lengths differ substantially.
        if abs(len(word) - len(suggestion)) > 2:
            return word

        replacement = _preserve_case(word, suggestion)
        corrections[word] = replacement

        return replacement

    corrected = re.sub(
        r"\b[A-Za-z]+\b",
        replace_unknown,
        corrected,
    )

    return corrected, corrections


# --------------------------------------------------
# 8. Extract entities, dates, amounts, and keywords
# --------------------------------------------------
def extract_text(text):
    """Correct text and extract useful information from it."""
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Text cannot be empty.")

    original_text = re.sub(r"\s+", " ", text).strip()

    corrected_text, corrections = correct_text(original_text)
    doc = nlp(corrected_text)

    entities = [
        {
            "text": entity.text,
            "label": entity.label_,
        }
        for entity in doc.ents
    ]

    names = [
        entity["text"]
        for entity in entities
        if entity["label"] in {"PERSON", "ORG"}
    ]

    locations = [
        entity["text"]
        for entity in entities
        if entity["label"] in {"GPE", "LOC", "FAC"}
    ]

    entity_dates = [
        entity["text"]
        for entity in entities
        if entity["label"] == "DATE"
    ]

    numeric_dates = re.findall(
        r"\b(?:"
        r"\d{1,2}[/-]\d{1,2}[/-]\d{2,4}"
        r"|"
        r"\d{4}-\d{1,2}-\d{1,2}"
        r")\b",
        corrected_text,
    )

    amounts = re.findall(
        r"(?:₹|Rs\.?\s*|INR\s*)[\d,]+(?:\.\d{1,2})?"
        r"|(?:USD\s*|\$)[\d,]+(?:\.\d{1,2})?",
        corrected_text,
        flags=re.IGNORECASE,
    )

    keywords = sorted({
        token.lemma_.lower()
        for token in doc
        if (
            not token.is_stop
            and not token.is_punct
            and not token.is_space
            and token.is_alpha
            and len(token.text) > 2
        )
    })

    category_matches = {
        nlp.vocab.strings[match_id]
        for match_id, start, end in matcher(doc)
    }

    possible_categories = sorted(category_matches)

    return {
        "original_text": original_text,
        "corrected_text": corrected_text,
        "corrections": corrections,
        "entities": entities,
        "names": sorted(set(names)),
        "locations": sorted(set(locations)),
        "dates": sorted(set(entity_dates + numeric_dates)),
        "amounts": sorted(set(amounts)),
        "keywords": keywords,
        "possible_categories": possible_categories,
        "suggested_category": (
            possible_categories[0]
            if possible_categories
            else ""
        ),
    }


# --------------------------------------------------
# 9. Backward-compatible complaint extraction
# --------------------------------------------------
def extract_complaint(text):
    """Keep compatibility with existing complaint routes."""
    result = extract_text(text)

    result["missing_information"] = []

    if not result["names"]:
        result["missing_information"].append(
            "person_or_organization"
        )

    if not result["dates"]:
        result["missing_information"].append("incident_date")

    if not result["possible_categories"]:
        result["missing_information"].append("complaint_category")

    return result


# --------------------------------------------------
# 10. Shared preprocessing for the AI Assistant
# --------------------------------------------------
def preprocess_user_message(text):
    """Use the same text preprocessing for AI Assistant messages."""
    return extract_text(text)