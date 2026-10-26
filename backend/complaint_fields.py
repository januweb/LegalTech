import re


COMPLAINT_FIELDS_BY_STEP = {
    0: ("title", "description", "category", "incident_date", "incident_location"),
    1: (
        "complainant_name",
        "complainant_phone",
        "opposite_party_name",
        "opposite_party_address",
        "witnesses_exist",
        "witness_details",
    ),
    2: (
        "evidence_types",
        "supporting_documents_exist",
        "contacted_opposite_party",
        "opposite_party_response",
    ),
}


def normalize_complaint_fields(parsed_fields, step=None, source_text=None):
    if step is None:
        desired_fields = ("title", "description", "category")
    elif type(step) is not int or step < 0 or step > 4:
        raise ValueError("Complaint step must be between 0 and 4.")
    else:
        desired_fields = COMPLAINT_FIELDS_BY_STEP.get(
            step,
            tuple(
                field
                for step_fields in COMPLAINT_FIELDS_BY_STEP.values()
                for field in step_fields
            ),
        )

    if not isinstance(parsed_fields, dict):
        raise ValueError("Complaint field suggestions must be a JSON object.")

    suggestions = {}
    for key in desired_fields:
        value = parsed_fields.get(key)
        if key in {
            "witnesses_exist",
            "supporting_documents_exist",
            "contacted_opposite_party",
        }:
            source_value = _explicit_boolean_from_text(source_text, key)
            suggestions[key] = (
                source_value
                if source_value is not None
                else value if isinstance(value, bool) else None
            )
        elif key == "evidence_types":
            allowed = {
                "bills_receipts", "messages", "photos", "videos",
                "agreements", "other",
            }
            model_suggestions = (
                [item for item in value if item in allowed]
                if isinstance(value, list)
                and all(isinstance(item, str) for item in value)
                else None
            )
            explicit_types = _explicit_evidence_types(source_text)
            suggestions[key] = (
                explicit_types
                if explicit_types is not None
                else model_suggestions
            )
        else:
            suggestions[key] = (
                value.strip()
                if isinstance(value, str)
                and value.strip()
                and not re.search(
                    r"[\u0900-\u097f\u0b80-\u0bff\u0c00-\u0c7f\u0c80-\u0cff]",
                    value,
                )
                else None
            )
    if "category" in suggestions and suggestions["category"]:
        normalized_category = suggestions["category"].strip().lower()
        suggestions["category"] = (
            normalized_category
            if normalized_category in {
                "consumer", "employment", "property", "family",
                "criminal", "civil", "cybercrime", "other",
            }
            else None
        )
    return suggestions


def _explicit_boolean_from_text(text, field):
    if not isinstance(text, str) or not text.strip():
        return None

    patterns = {
        "witnesses_exist": (
            (r"\bno\s+(?:known\s+)?witness(?:es)?\b", False),
            (r"\bwithout\s+(?:any\s+)?witness(?:es)?\b", False),
            (r"\b(?:there (?:are|were)|i have|we have)\s+no\s+witness(?:es)?\b", False),
            (r"\b(?:there (?:is|are|was|were)|i have|we have)\s+(?:(?:a|some|one|two|three|several)\s+)?witness(?:es)?\b", True),
            (r"\bwitness(?:es)?\s+(?:exist|exists|are present|were present|is present)\b", True),
        ),
        "supporting_documents_exist": (
            (r"\bno\s+(?:supporting\s+)?(?:documents?|evidence|files?|proof)\b", False),
            (r"\b(?:do not|don't|did not|didn't|have not|haven't)\s+(?:have\s+)?(?:any\s+)?(?:supporting\s+)?(?:documents?|evidence|files?|proof)\b", False),
            (r"\b(?:i|we)\s+(?:have|kept|saved|possess)\s+(?:the\s+|a\s+|an\s+|my\s+|our\s+|some\s+)?(?:supporting\s+)?(?:documents?|evidence|files?|proof|receipts?|bills?|invoices?|messages?|photos?|videos?|agreements?)\b", True),
            (r"\bsupporting\s+(?:documents?|evidence)\s+(?:exist|are available)\b", True),
        ),
        "contacted_opposite_party": (
            (r"\b(?:i|we)\s+(?:did not|didn't|never|have not|haven't)\s+(?:contact(?:ed)?|call(?:ed)?|reach(?:ed)?|message(?:d)?|speak(?:\s+with)?)\b", False),
            (r"\b(?:i|we)\s+(?:have\s+)?(?:contacted|called|reached|messaged|spoke(?:\s+with)?|approached)\b", True),
        ),
    }
    for pattern, value in patterns.get(field, ()):
        if re.search(pattern, text, flags=re.IGNORECASE):
            return value
    return None


def _explicit_evidence_types(text):
    if not isinstance(text, str) or not text.strip():
        return None

    categories = (
        ("bills_receipts", r"\b(?:bills?|receipts?|invoices?|proof of purchase)\b"),
        ("messages", r"\b(?:messages?|text messages?|texts?|whats?app|emails?)\b"),
        ("photos", r"\b(?:photos?|pictures?|images?)\b"),
        ("videos", r"\b(?:videos?|video recordings?)\b"),
        ("agreements", r"\b(?:agreements?|contracts?)\b"),
        ("other", r"\bother (?:evidence|supporting documents?|proof)\b"),
    )
    found = []
    for category, pattern in categories:
        for match in re.finditer(pattern, text, flags=re.IGNORECASE):
            prefix = text[max(0, match.start() - 80):match.start()]
            prefix = re.split(
                r"[,.;!?]|\b(?:but|however)\b",
                prefix,
                flags=re.IGNORECASE,
            )[-1]
            negated = re.search(
                r"\b(?:no|without|not|never|do not|don't|did not|didn't|"
                r"have not|haven't|lack(?:s|ed)?)\b(?:\s+\w+){0,3}\s*$",
                prefix,
                flags=re.IGNORECASE,
            )
            if not negated:
                found.append(category)
                break
    return found
