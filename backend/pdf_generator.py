from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    KeepTogether,
)

BASE_DIR = Path(__file__).resolve().parent
DOCUMENTS_DIR = BASE_DIR / "documents"


def safe_text(value):
    """Escape text before inserting it into a ReportLab paragraph."""
    if value is None or not str(value).strip():
        return "Not provided"
    return escape(str(value).strip()).replace("\n", "<br/>")


def yes_no(value):
    if value is True:
        return "Yes"
    if value is False:
        return "No"
    return value


def generate_dossier(complaint, applicant=None):
    """Generate an A4 complaint intake summary and return its file path."""
    applicant = applicant or {}
    DOCUMENTS_DIR.mkdir(parents=True, exist_ok=True)

    dossier_id = f"LT-{datetime.now(timezone.utc):%Y%m%d}-{uuid4().hex[:8].upper()}"
    timestamp = datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC")
    filename = f"{dossier_id}.pdf"
    file_path = DOCUMENTS_DIR / filename

    doc = SimpleDocTemplate(
        str(file_path),
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=20 * mm,
        title="Legal Tech - Complaint Intake Summary",
        author="Legal Tech",
    )

    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(
        name="DossierTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=17,
        leading=21,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#593D2B"),
        spaceAfter=4,
    ))
    styles.add(ParagraphStyle(
        name="DossierSubtitle",
        parent=styles["Normal"],
        fontSize=9,
        leading=12,
        alignment=TA_CENTER,
        spaceAfter=10,
    ))
    styles.add(ParagraphStyle(
        name="SectionHeading",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=10,
        leading=13,
        textColor=colors.white,
        backColor=colors.HexColor("#593D2B"),
        borderPadding=6,
        spaceBefore=9,
        spaceAfter=7,
        keepWithNext=True,
    ))
    styles.add(ParagraphStyle(
        name="Field",
        parent=styles["BodyText"],
        fontSize=8.5,
        leading=12,
        spaceAfter=5,
        wordWrap="CJK",
    ))
    styles.add(ParagraphStyle(
        name="SmallNote",
        parent=styles["BodyText"],
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#444444"),
        spaceBefore=5,
        spaceAfter=6,
    ))

    story = []

    def p(text, style="Field"):
        story.append(Paragraph(text, styles[style]))

    def field(label, value):
        p(f"<b>{escape(label)}:</b> {safe_text(value)}")

    def section(title):
        story.append(Paragraph(title, styles["SectionHeading"]))

    def blank_lines(count=2):
        for _ in range(count):
            p("________________________________________________________________________________")

    story.append(Paragraph("LEGAL TECH", styles["DossierTitle"]))
    story.append(Paragraph(
        "Complaint Intake Summary for Advocate Review",
        styles["DossierSubtitle"],
    ))

    p(f"<b>Document ID:</b> {dossier_id}")
    p(f"<b>Recording Timestamp:</b> {timestamp}")
    p("<b>Processing Status:</b> USER-REVIEWED INTAKE")
    p("<b>Purpose:</b> For filing a complaint.")
    if complaint.get("id") is not None:
        field("Case ID", complaint.get("id"))
    if complaint.get("status"):
        field("Case status", complaint.get("status"))

    section("I. STATEMENT OF CAUSE")
    field("Title of Matter", complaint.get("title"))
    field(
        "Legal Domain",
        str(complaint.get("category") or "").replace("_", " ").title(),
    )
    field("Date of Incident", complaint.get("incident_date"))
    field("Incident Location", complaint.get("incident_location"))
    p("<b>Statement of Facts:</b>")
    p(safe_text(complaint.get("description")))
    blank_lines(2)

    section("II. REGISTERED PARTIES &amp; WITNESSES")
    p("<b>1. APPLICANT</b>")
    field(
        "Full Name",
        complaint.get("complainant_name")
        or applicant.get("full_name")
        or applicant.get("name"),
    )
    field("Contact Number", complaint.get("complainant_phone") or applicant.get("phone"))
    field("Email", applicant.get("email"))
    field("Domicile", applicant.get("domicile"))

    p("<b>2. RESPONDENT / OPPOSING PARTY</b>")
    field("Full Name ", complaint.get("opposite_party_name") or complaint.get("respondent_name"))
    field("Contact / Address", complaint.get("opposite_party_address") or complaint.get("respondent_address"))

    p("<b>3. WITNESS TESTIMONY</b>")
    field("Witnesses Available", yes_no(complaint.get("witnesses_exist")))
    field("Witness Particulars", complaint.get("witness_details"))

    section("III. EVIDENTIARY RECORD &amp; EXHIBITS")
    evidence_types = set(complaint.get("evidence_types") or [])
    for key, label in (
        ("bills_receipts", "Bills / receipts"),
        ("messages", "Messages"),
        ("photos", "Photos"),
        ("videos", "Videos"),
        ("agreements", "Agreements"),
        ("other", "Other"),
    ):
        p(f"[{'X' if key in evidence_types else ' '}] {escape(label)}")
    field(
        "Supporting documents available",
        yes_no(complaint.get("supporting_documents_exist")),
    )
    for index, evidence in enumerate(complaint.get("evidence", []), start=1):
        field(f"Uploaded evidence {index}", evidence.get("file_name"))
    field(
        "Contacted opposite party",
        yes_no(complaint.get("contacted_opposite_party")),
    )
    field("Opposite party response", complaint.get("opposite_party_response"))

    
    section("IV. REVIEW &amp; ACKNOWLEDGEMENT")
    field(
        "Information confirmed by complainant",
        yes_no(complaint.get("information_confirmed")),
    )
    p("<b>COMPLAINANT CONFIRMATION:</b>")
    p(
        "The complainant reviewed the information submitted through LegalTech. "
        "This intake document is not an affidavit, formal legal filing or "
        "substitute for review by a qualified advocate."
    )
    story.append(Spacer(1, 14 * mm))
    p("________________________________________          ____________________")
    p("Applicant Signature                                      Date")
    story.append(Spacer(1, 8 * mm))
    p("<b>ADVOCATE INTAKE ACKNOWLEDGEMENT:</b>")
    p(
        "Received for formal legal evaluation, preliminary consultation "
        "and conflict check via Legal Tech."
    )
    story.append(Spacer(1, 12 * mm))
    p("________________________________________          ____________________")
    p("Advocate Signature                       Bar Council Registration / Roll No.")
    p("Date of Receipt: ____________________")

    def add_page_number(canvas, document):
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#666666"))
        canvas.drawString(18 * mm, 10 * mm, "PROCESSED BY LEGAL TECH, CONFIDENTIAL")
        canvas.drawRightString(
            A4[0] - 18 * mm,
            10 * mm,
            f"Page {document.page}",
        )
        canvas.restoreState()

    doc.build(
        story,
        onFirstPage=add_page_number,
        onLaterPages=add_page_number,
    )

    return str(file_path), filename, dossier_id