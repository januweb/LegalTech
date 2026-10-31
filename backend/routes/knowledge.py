"""Knowledge Base categories, structured legal topics, and verified statutory repositories."""

from copy import deepcopy
import logging
import time
from flask import Blueprint, jsonify, request
from llm_service import (
    AIProvidersUnavailable,
    LANGUAGE_NAMES,
    translate_knowledge_content,
)
from routes.learning import SUPPORTED_LANGUAGES

logger = logging.getLogger(__name__)

knowledge_bp = Blueprint("knowledge", __name__)
KNOWLEDGE_CATEGORY_TRANSLATION_DEADLINE_SECONDS = 60

KNOWLEDGE_CATEGORIES = [
    {
        "id": "consumer",
        "name": "Consumer Law",
        "icon": "🛒",
        "tagline": "Protections against defective goods, service deficiencies, and unfair trade practices",
        "description": "Comprehensive protections under the Consumer Protection Act, 2019 governing defective products, service deficiencies, unfair trade practices, misleading advertisements, and e-commerce transactions across District, State, and National Consumer Commissions.",
        "governing_statutes": [
            "Consumer Protection Act, 2019 (Act No. 35 of 2019)",
            "Consumer Protection (E-Commerce) Rules, 2020",
            "Consumer Protection (Consumer Disputes Redressal Commissions) Rules, 2020",
        ],
        "topics": [
            {
                "id": "defective-goods-service-deficiency",
                "title": "Defective Goods & Deficiency in Service",
                "summary": "Legal rights when purchased goods have manufacturing faults or services lack promised quality, standard, or safety.",
                "verified_statutes": [
                    {
                        "act": "Consumer Protection Act, 2019",
                        "section": "Section 2(10) (Defect) & Section 2(11) (Deficiency)",
                        "authority": "Ministry of Consumer Affairs, Government of India",
                        "summary": "Defines defect as any fault, imperfection, or shortcoming in quality, quantity, potency, purity, or standard. Deficiency applies similarly to services.",
                    },
                    {
                        "act": "Consumer Protection Act, 2019",
                        "section": "Section 35 & Section 39",
                        "authority": "Supreme Court of India (e.g. Lucknow Development Authority v. M.K. Gupta)",
                        "summary": "Empowers Consumer Commissions to order replacement, refund of price with interest, removal of defect, and compensation for injury or mental agony.",
                    },
                ],
                "key_rights": [
                    "Right to receive goods and services conforming to statutory safety and quality standards.",
                    "Right to claim full refund, replacement, or repair for defective articles.",
                    "Right to seek monetary compensation for financial loss, inconvenience, or harassment.",
                    "Product liability claims against manufacturers and sellers for harm caused by defective products.",
                ],
                "procedure": [
                    "Preserve all purchase receipts, warranties, tax invoices, and correspondence.",
                    "Issue a formal written legal notice or written complaint to the merchant demanding rectification within 15 to 30 days.",
                    "File a consumer complaint through the National Consumer Helpline (1915) or e-Daakhil portal (edaakhil.nic.in).",
                    "Approach the competent District Consumer Disputes Redressal Commission having jurisdiction.",
                ],
                "sample_question": "How do I file a consumer complaint for a defective appliance when the manufacturer refuses replacement under warranty?",
            },
            {
                "id": "ecommerce-misleading-ads",
                "title": "E-Commerce Grievances & Misleading Advertisements",
                "summary": "Safeguards against bait pricing, counterfeit goods, non-delivery, cancellation penalties, and deceptive endorsements.",
                "verified_statutes": [
                    {
                        "act": "Consumer Protection (E-Commerce) Rules, 2020",
                        "section": "Rules 4, 5 & 6",
                        "authority": "Gazette of India, Extraordinary",
                        "summary": "Mandates transparent display of seller details, country of origin, return and refund policies, and appointment of a resident Grievance Officer.",
                    },
                    {
                        "act": "Consumer Protection Act, 2019",
                        "section": "Section 21 & Section 89",
                        "authority": "Central Consumer Protection Authority (CCPA)",
                        "summary": "Empowers CCPA to impose penalties up to ₹10 Lakhs (and up to ₹50 Lakhs for subsequent violations) for false or misleading advertisements.",
                    },
                ],
                "key_rights": [
                    "Mandatory grievance officer acknowledgment of complaints within 48 hours and resolution within one month.",
                    "Prohibition of cancellation charges on consumers unless similar charges are borne by the marketplace.",
                    "No manipulation of search results or biased ranking of preferred sellers without disclosure.",
                ],
                "procedure": [
                    "File grievance directly with the platform's designated Grievance Redressal Officer.",
                    "If unaddressed within 48 hours, lodge a ticket on INGRAM (consumerhelpline.gov.in).",
                    "Submit formal complaint to the Central Consumer Protection Authority (CCPA) for systemic deceptive practices.",
                ],
                "sample_question": "What legal action can be taken against an online shopping app that refuses to refund a missing item?",
            },
            {
                "id": "consumer-forum-jurisdiction",
                "title": "Three-Tier Consumer Forum Hierarchy & Pecuniary Limits",
                "summary": "Jurisdictional thresholds, filing fee structures, and limitation periods for initiating consumer proceedings.",
                "verified_statutes": [
                    {
                        "act": "Consumer Protection Act, 2019",
                        "section": "Sections 34, 47, 58 & 69",
                        "authority": "National Consumer Disputes Redressal Commission (NCDRC)",
                        "summary": "Establishes District Commission jurisdiction up to ₹50 Lakhs; State Commission from ₹50 Lakhs to ₹2 Crores; National Commission above ₹2 Crores. 2-year limitation period from cause of action.",
                    },
                ],
                "key_rights": [
                    "No requirement of mandatory advocate representation; consumers can appear in person or through authorized representative.",
                    "Right to file complaint where the complainant resides or works, not solely where the seller is located.",
                    "Provision for online filing, virtual hearings, and court-assisted mediation.",
                ],
                "procedure": [
                    "Calculate total value of consideration paid plus compensation claimed.",
                    "Draft complaint outlining facts, deficiency, proof of payment, and specific relief claimed.",
                    "File within 2 years from the date on which the cause of action arose (Section 69).",
                    "Appeal against District Commission orders to State Commission within 45 days.",
                ],
                "sample_question": "Which consumer commission has jurisdiction for a service claim of ₹25 Lakhs and what is the limitation period?",
            },
        ],
    },
    {
        "id": "employment",
        "name": "Employment Law",
        "icon": "💼",
        "tagline": "Workplace rights, wrongful termination, wage protections, and harassment safeguards",
        "description": "Statutory employment rights governing wage payments, wrongful termination, retrenchment compensation, continuous service gratuity, workplace harassment prevention, and industrial dispute resolution.",
        "governing_statutes": [
            "Code on Wages, 2019 (Act No. 29 of 2019)",
            "Industrial Disputes Act, 1947",
            "Sexual Harassment of Women at Workplace (POSH) Act, 2013",
            "Payment of Gratuity Act, 1972",
        ],
        "topics": [
            {
                "id": "wrongful-termination-retrenchment",
                "title": "Wrongful Termination & Retrenchment Safeguards",
                "summary": "Protections against arbitrary dismissal, mandatory notice periods, and statutory retrenchment compensation.",
                "verified_statutes": [
                    {
                        "act": "Industrial Disputes Act, 1947",
                        "section": "Section 25F, 25G & 25H",
                        "authority": "Supreme Court of India (e.g. State Bank of India v. N. Sundara Money)",
                        "summary": "Requires 1 month notice in writing (or wages in lieu thereof) and retrenchment compensation equivalent to 15 days average pay for every completed year of continuous service.",
                    },
                ],
                "key_rights": [
                    "Right to fair inquiry and principles of natural justice prior to disciplinary dismissal.",
                    "Right to statutory retrenchment compensation for continuous service of 240 days or more.",
                    "Principle of 'last come, first go' (Section 25G) in case of business redundancies.",
                ],
                "procedure": [
                    "Request written termination reasons and full and final settlement computation.",
                    "Verify non-compete enforceability (Section 27 of Indian Contract Act renders post-employment non-compete clauses void).",
                    "Send formal representation or demand notice for reinstatement or statutory settlement.",
                    "Raise an industrial dispute before the Conciliation Officer / Labour Commissioner.",
                ],
                "sample_question": "Is an employer legally required to pay severance or notice pay when terminating an employee without disciplinary misconduct?",
            },
            {
                "id": "wage-payment-gratuity",
                "title": "Wage Protections, Overtime & Statutory Gratuity",
                "summary": "Statutory deadlines for wage disbursal, unauthorized deduction limits, and continuous service gratuity calculations.",
                "verified_statutes": [
                    {
                        "act": "Code on Wages, 2019",
                        "section": "Sections 17, 18 & 19",
                        "authority": "Ministry of Labour & Employment",
                        "summary": "Wages must be disbursed by the 7th or 10th of following month. Deductions cannot exceed 50% of total wages.",
                    },
                    {
                        "act": "Payment of Gratuity Act, 1972",
                        "section": "Section 4",
                        "authority": "Supreme Court of India",
                        "summary": "Gratuity is payable on termination of employment after continuous service of at least 5 years, calculated as (15 * Last Drawn Wage * Years) / 26.",
                    },
                ],
                "key_rights": [
                    "Gratuity is immune from court attachments and cannot be withheld arbitrarily without certified forfeiture proceedings.",
                    "Right to receive equal remuneration without gender discrimination for same or similar work.",
                    "Timely payout of accrued leave encashment and statutory provident fund (EPF) transfers.",
                ],
                "procedure": [
                    "Submit Form I to employer for payment of gratuity within 30 days of leaving.",
                    "If employer fails to pay within 30 days, file Form N before the Controlling Authority under Gratuity Act.",
                    "Claim interest at statutory rate (normally 10% per annum) for delayed gratuity disbursals.",
                ],
                "sample_question": "How is statutory gratuity calculated in India and what can an employee do if an employer withholds it?",
            },
            {
                "id": "posh-workplace-harassment",
                "title": "Workplace Harassment & POSH Compliance",
                "summary": "Mandatory internal complaints committee mechanisms, time-bound inquiries, and protections against retaliation.",
                "verified_statutes": [
                    {
                        "act": "Sexual Harassment of Women at Workplace (Prevention, Prohibition and Redressal) Act, 2013",
                        "section": "Sections 4, 9, 11, 12 & 13",
                        "authority": "Supreme Court of India (Vishaka guidelines & POSH Rules)",
                        "summary": "Mandatory Internal Complaints Committee (ICC) in every establishment with 10 or more employees, presided over by a senior woman employee. Inquiries must be completed within 90 days.",
                    },
                ],
                "key_rights": [
                    "Right to file complaint within 3 months (extendable by ICC by another 3 months upon reasonable grounds).",
                    "Right to interim relief during inquiry, including transfer of respondent or complainant, or up to 3 months paid leave.",
                    "Strict confidentiality of identity of complainant, witnesses, and inquiry proceedings.",
                ],
                "procedure": [
                    "Submit 6 copies of written complaint along with supporting evidence to the presiding officer of ICC.",
                    "Participate in inquiry proceedings conducted under principles of natural justice.",
                    "ICC submits report within 10 days of inquiry completion to employer and district officer.",
                    "Appeal against findings or recommendations to industrial tribunal within 90 days.",
                ],
                "sample_question": "What is the procedure and timeline for the Internal Complaints Committee (ICC) under the POSH Act?",
            },
        ],
    },
    {
        "id": "property",
        "name": "Property Law",
        "icon": "🏠",
        "tagline": "Real estate transactions, title verification, tenancy agreements, and RERA protections",
        "description": "Statutory legal rules governing transfer of immovable property, sale deeds, gift deeds, compulsory registration, RERA builder disputes, delayed possession, and landlord-tenant rights.",
        "governing_statutes": [
            "Transfer of Property Act, 1882 (Act No. 4 of 1882)",
            "Real Estate (Regulation and Development) Act, 2016 (RERA)",
            "Registration Act, 1908",
            "Indian Easements Act, 1882",
        ],
        "topics": [
            {
                "id": "transfer-sale-title-verification",
                "title": "Sale of Immovable Property & Due Diligence",
                "summary": "Essential elements of a valid sale deed, title investigation, encumbrance checks, and compulsory registration.",
                "verified_statutes": [
                    {
                        "act": "Transfer of Property Act, 1882",
                        "section": "Section 54 (Sale) & Section 55 (Rights & Liabilities)",
                        "authority": "Supreme Court of India (Suraj Lamp & Industries v. State of Haryana)",
                        "summary": "Sale of immovable property valued over ₹100 can only be made by a registered instrument. Agreement to Sell (GPA/SA) does not convey legal title.",
                    },
                    {
                        "act": "Registration Act, 1908",
                        "section": "Section 17 & Section 49",
                        "authority": "Inspector General of Registration",
                        "summary": "Mandatory registration of documents transferring title; unregistered instruments cannot affect property or be received as evidence of transaction.",
                    },
                ],
                "key_rights": [
                    "Buyer's right to inspect parent deeds, title chain documents for at least 30 years, and tax receipts.",
                    "Seller's duty to disclose latent defects in property or title known to the seller.",
                    "Right to Encumbrance Certificate (EC) verifying freedom from mortgages or pending court attachments.",
                ],
                "procedure": [
                    "Conduct 30-year title search and verify municipal tax and layout approvals (e.g. DTCP/BDA/RERA).",
                    "Execute bilateral Agreement for Sale with clear consideration, possession date, and refund penalty clauses.",
                    "Pay required stamp duty and register Sale Deed before the Sub-Registrar within 4 months of execution.",
                    "Apply for mutation in municipal and revenue records (Patta/Khata).",
                ],
                "sample_question": "Why is an Agreement to Sell or General Power of Attorney (GPA) insufficient to prove legal property ownership in India?",
            },
            {
                "id": "rera-homebuyer-protections",
                "title": "RERA Protections & Delayed Possession Remedies",
                "summary": "Homebuyer statutory rights under RERA, escrow account requirements, and interest penalties for delayed builder possession.",
                "verified_statutes": [
                    {
                        "act": "Real Estate (Regulation and Development) Act, 2016",
                        "section": "Section 18 & Section 19",
                        "authority": "RERA Appellate Tribunal & Supreme Court (Pioneer Urban v. Union of India)",
                        "summary": "If promoter fails to give possession in accordance with terms of agreement, promoter is liable to return amount received with statutory interest (MCLR + 2%) or pay monthly interest till possession.",
                    },
                ],
                "key_rights": [
                    "Right to withdraw from project and demand full refund with interest if possession is delayed beyond agreed date.",
                    "Promoters cannot alter sanctioned plans or structural specifications without written consent of 2/3rd of allottees.",
                    "Defect liability period: promoter must rectify structural defects within 5 years of possession without charge.",
                ],
                "procedure": [
                    "Check builder's RERA registration number and quarterly progress reports on the state RERA web portal.",
                    "Calculate delay compensation using RERA prescribed interest rate.",
                    "File Form M / complaint online before the Real Estate Regulatory Authority of the respective state.",
                    "Execute RERA recovery warrant through civil revenue authorities if builder fails to comply.",
                ],
                "sample_question": "Can a homebuyer claim full refund with interest under RERA if the developer delays flat possession by over two years?",
            },
            {
                "id": "tenancy-eviction-safeguards",
                "title": "Tenancy Rights, Security Deposits & Eviction Laws",
                "summary": "Fair rental practices, security deposit caps, notice requirements, and safeguards against unlawful eviction.",
                "verified_statutes": [
                    {
                        "act": "Transfer of Property Act, 1882",
                        "section": "Section 106 & Section 111",
                        "authority": "State Rent Control Acts & Model Tenancy Act",
                        "summary": "Leases determine by lapse of time or forfeiture. Unilateral disconnection of essential amenities (water, power) is strictly unlawful.",
                    },
                ],
                "key_rights": [
                    "Right to peaceful quiet enjoyment without arbitrary landlord intrusion without prior notice.",
                    "Protection against self-help eviction; landlords must follow due process of law through competent rent courts.",
                    "Prompt refund of security deposit upon peaceful handover of premises subject only to reasonable utility deductions.",
                ],
                "procedure": [
                    "Execute registered or notarized lease agreement specifying lock-in period, rent, and maintenance terms.",
                    "Maintain written rent receipts or bank transaction records for every rental payment.",
                    "In case of harassment or amenity disconnection, file petition before Rent Controller or jurisdictional Civil Court.",
                ],
                "sample_question": "What legal protections prevent a landlord from cutting off water or electricity to forcibly evict a tenant?",
            },
        ],
    },
    {
        "id": "family",
        "name": "Family Law",
        "icon": "👨‍👩‍👧",
        "tagline": "Divorce procedures, maintenance, custody rights, and domestic violence safeguards",
        "description": "Statutory family law rights regarding mutual consent and contested divorce, interim and permanent maintenance, child custody and welfare, and protections under the Domestic Violence Act.",
        "governing_statutes": [
            "Hindu Marriage Act, 1955 / Special Marriage Act, 1954",
            "Protection of Women from Domestic Violence Act, 2005 (PWDVA)",
            "Guardians and Wards Act, 1890 / Hindu Minority & Guardianship Act, 1956",
            "Family Courts Act, 1984",
        ],
        "topics": [
            {
                "id": "divorce-mutual-consent-contested",
                "title": "Mutual Consent & Contested Divorce Procedures",
                "summary": "Grounds for matrimonial dissolution, the 6-month statutory cooling-off period, and waiver guidelines.",
                "verified_statutes": [
                    {
                        "act": "Hindu Marriage Act, 1955",
                        "section": "Section 13 (Contested) & Section 13B (Mutual Consent)",
                        "authority": "Supreme Court of India (Amardeep Singh v. Harveen Kaur)",
                        "summary": "Mutual consent divorce requires 1 year living separately. The 6-month cooling off period under Section 13B(2) can be waived by Family Court where mediation fails and reconciliation is impossible.",
                    },
                ],
                "key_rights": [
                    "Right to mutual consent petition jointly signed with agreed terms of alimony, child custody, and property.",
                    "Right to claim divorce on established statutory grounds including cruelty, desertion (2+ years), adultery, and mental unsoundness.",
                    "Mandatory referral to court-assisted conciliation/mediation under Family Courts Act before trial.",
                ],
                "procedure": [
                    "First Motion: Joint petition filed before Family Court along with settlement agreement.",
                    "Cooling-off Period: 6 to 18 months window (application for waiver can be filed after 1 week if requirements met).",
                    "Second Motion: Final statements recorded and formal decree of divorce issued.",
                ],
                "sample_question": "How can the six-month statutory cooling-off period for mutual consent divorce be waived under Indian law?",
            },
            {
                "id": "maintenance-alimony-rights",
                "title": "Maintenance & Permanent Alimony Entitlements",
                "summary": "Interim and final financial support for spouses and children under matrimonial and secular criminal statutes.",
                "verified_statutes": [
                    {
                        "act": "Bharatiya Nagarik Suraksha Sanhita, 2023 / CrPC, 1973",
                        "section": "Section 144 BNSS / Section 125 CrPC",
                        "authority": "Supreme Court of India (Rajnesh v. Neha)",
                        "summary": "Summary remedy for maintenance of wives, children, and parents unable to maintain themselves. Mandatory filing of comprehensive affidavit of assets and liabilities.",
                    },
                    {
                        "act": "Hindu Marriage Act, 1955",
                        "section": "Section 24 (Interim) & Section 25 (Permanent Alimony)",
                        "authority": "Supreme Court of India",
                        "summary": "Provides litigation expenses and monthly pendente lite maintenance commensurate with the lifestyle and income of the parties.",
                    },
                ],
                "key_rights": [
                    "Interim maintenance begins from the date of filing the application, not date of judicial order.",
                    "Both parents have legal obligation to contribute to child educational and medical welfare according to financial capability.",
                    "Working women are not automatically disentangled from maintenance if earning is insufficient to maintain marital standard.",
                ],
                "procedure": [
                    "File maintenance petition accompanied by detailed income, asset, liability, and expenditure disclosure.",
                    "Court issues notice to respondent to submit counter affidavit of assets.",
                    "Family Court passes interim order within 60 days of service of notice.",
                ],
                "sample_question": "What factors do family courts consider when determining interim maintenance and permanent alimony?",
            },
            {
                "id": "domestic-violence-safeguards",
                "title": "Domestic Violence Safeguards & Residence Orders",
                "summary": "Emergency civil and criminal relief against physical, verbal, emotional, sexual, and economic abuse in domestic relationships.",
                "verified_statutes": [
                    {
                        "act": "Protection of Women from Domestic Violence Act, 2005",
                        "section": "Sections 3, 12, 17, 18 & 19",
                        "authority": "Supreme Court of India (Satish Chander Ahuja v. Sneha Ahuja)",
                        "summary": "Secures right to reside in shared household regardless of ownership. Empowers Magistrate to pass protection orders, monetary relief, custody orders, and compensation.",
                    },
                ],
                "key_rights": [
                    "Right to reside in shared household without threat of unlawful dispossession by in-laws or spouse.",
                    "Protection Orders prohibiting abuser from communicating, entering victim's workplace, or committing acts of violence.",
                    "Emergency medical aid, shelter home assistance, and free legal aid through Protection Officers.",
                ],
                "procedure": [
                    "Lodge Domestic Incident Report (DIR) with local Protection Officer, Service Provider, or Magistrate.",
                    "Magistrate fixes hearing date within 3 days of receipt of application.",
                    "Ex-parte interim protection order can be granted immediately if prima facie danger exists.",
                ],
                "sample_question": "What is a Residence Order under Section 19 of the Domestic Violence Act and who can claim it?",
            },
        ],
    },
    {
        "id": "criminal",
        "name": "Criminal Law",
        "icon": "⚖️",
        "tagline": "FIR registration, bail procedures, rights upon arrest, and criminal defense",
        "description": "Fundamental statutory safeguards under the Bharatiya Nyaya Sanhita (BNS) and Bharatiya Nagarik Suraksha Sanhita (BNSS), governing FIR filings, Zero FIRs, anticipatory bail, arrest safeguards, and criminal trial procedure.",
        "governing_statutes": [
            "Bharatiya Nyaya Sanhita, 2023 (BNS) / Indian Penal Code, 1860 (IPC)",
            "Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS) / Code of Criminal Procedure, 1973 (CrPC)",
            "Bharatiya Sakshya Adhiniyam, 2023 (BSA) / Indian Evidence Act, 1872",
            "Constitution of India (Articles 20, 21, and 22)",
        ],
        "topics": [
            {
                "id": "fir-registration-zero-fir",
                "title": "Filing First Information Report (FIR) & Zero FIR",
                "summary": "Mandatory duty of police to record cognizable offenses, jurisdictional exceptions, and legal remedies when police refuse to file.",
                "verified_statutes": [
                    {
                        "act": "Bharatiya Nagarik Suraksha Sanhita, 2023",
                        "section": "Section 173 BNSS (corresponding to Section 154 CrPC)",
                        "authority": "Constitution Bench of Supreme Court (Lalita Kumari v. Govt. of UP)",
                        "summary": "Registration of FIR is mandatory under Section 173 if information discloses commission of a cognizable offense. Zero FIR can be registered at any police station irrespective of territorial jurisdiction.",
                    },
                ],
                "key_rights": [
                    "Right to receive a free physical and electronic copy of registered FIR immediately.",
                    "Zero FIR right: Police cannot refuse complaint citing lack of territorial jurisdiction; they must register Zero FIR and transfer to competent station.",
                    "Remedy under Section 173(4) BNSS / 154(3) CrPC: Sending complaint by registered post to Superintendent of Police (SP).",
                    "Remedy under Section 175(3) BNSS / 156(3) CrPC: Approaching Judicial Magistrate to order investigation.",
                ],
                "procedure": [
                    "Submit signed written complaint detailing date, time, location, suspect details, and sequence of facts.",
                    "Obtain official stamp, signature, and FIR number on copy.",
                    "If station house officer refuses, dispatch written complaint to Superintendent of Police.",
                    "If still unaddressed, file criminal application under Section 175(3) BNSS before Magistrate.",
                ],
                "sample_question": "What is a Zero FIR and what legal remedies exist if the local police station refuses to register an FIR?",
            },
            {
                "id": "bail-regular-anticipatory",
                "title": "Bail Provisions: Bailable, Non-Bailable & Anticipatory",
                "summary": "Statutory rules for seeking pre-arrest protection, regular bail, and default statutory bail.",
                "verified_statutes": [
                    {
                        "act": "Bharatiya Nagarik Suraksha Sanhita, 2023",
                        "section": "Sections 478, 480 & 482 BNSS (Sections 436, 437 & 438 CrPC)",
                        "authority": "Supreme Court of India (Arnesh Kumar guidelines & Satender Kumar Antil)",
                        "summary": "In bailable offenses, bail is an absolute right upon furnishing surety. In non-bailable offenses, Session Court / High Court exercises judicial discretion. Section 482 BNSS governs Anticipatory Bail.",
                    },
                    {
                        "act": "Bharatiya Nagarik Suraksha Sanhita, 2023",
                        "section": "Section 187(3) BNSS (Section 167(2) CrPC)",
                        "authority": "Supreme Court of India (Default Bail)",
                        "summary": "Mandatory default bail if investigation is not completed and chargesheet not filed within 60 or 90 days of remand.",
                    },
                ],
                "key_rights": [
                    "Presumption of innocence until guilt is proven beyond reasonable doubt.",
                    "Right to apply for Anticipatory Bail when there is reasonable apprehension of arrest in non-bailable accusation.",
                    "Prohibition of mechanical arrest for offenses punishable with up to 7 years imprisonment without Section 35(3) BNSS notice.",
                ],
                "procedure": [
                    "File Anticipatory Bail application before Court of Session or High Court with supporting affidavits.",
                    "For regular bail, file bail application before jurisdictional Magistrate or Sessions Judge post-arrest.",
                    "Furnish bail bond and surety as directed in the judicial bail order.",
                ],
                "sample_question": "Under what circumstances does a Sessions Court grant Anticipatory Bail in non-bailable criminal allegations?",
            },
            {
                "id": "rights-of-arrested-person",
                "title": "Constitutional & Statutory Rights Upon Arrest",
                "summary": "Guarantees against custodial torture, mandatory production before Magistrate, and access to legal counsel.",
                "verified_statutes": [
                    {
                        "act": "Constitution of India & BNSS, 2023",
                        "section": "Article 22(1), Article 22(2) & Section 35, 47, 53 BNSS",
                        "authority": "Supreme Court of India (D.K. Basu v. State of West Bengal)",
                        "summary": "Right to be informed of grounds of arrest immediately; right to consult and be defended by a legal practitioner; mandatory production before nearest Magistrate within 24 hours excluding travel time.",
                    },
                ],
                "key_rights": [
                    "Right to have a family member or friend notified of arrest immediately.",
                    "Right to independent medical examination at the time of arrest and every 48 hours thereafter.",
                    "Right to free legal aid if unable to afford advocate representation.",
                    "Special safeguards for women: arrest only between sunrise and sunset by female police officers except in extraordinary judicial circumstances.",
                ],
                "procedure": [
                    "Verify identification memo and designation badge of arresting officer.",
                    "Demand entry in the general diary and preparation of arrest memo signed by at least one witness.",
                    "Assert right to silence against self-incrimination (Article 20(3)).",
                    "Appear before Magistrate within 24 hours to report any mistreatment or request bail.",
                ],
                "sample_question": "What mandatory guidelines established in D.K. Basu must police officers follow during an arrest?",
            },
        ],
    },
    {
        "id": "civil",
        "name": "Civil Law",
        "icon": "📜",
        "tagline": "Contracts, breach of agreement, civil injunctions, money recovery, and damages",
        "description": "Core civil litigation principles under the Indian Contract Act, Code of Civil Procedure (CPC), Specific Relief Act, and Limitation Act, covering contract disputes, interim injunctions, debt recovery suits, and legal notices.",
        "governing_statutes": [
            "Code of Civil Procedure, 1908 (Act No. 5 of 1908)",
            "Indian Contract Act, 1872 (Act No. 9 of 1872)",
            "Specific Relief Act, 1963 (Act No. 47 of 1963)",
            "Limitation Act, 1963",
        ],
        "topics": [
            {
                "id": "breach-of-contract-damages",
                "title": "Breach of Contract & Liquidated Damages",
                "summary": "Remedies when contractual commitments are breached, compensation calculations, and specific performance.",
                "verified_statutes": [
                    {
                        "act": "Indian Contract Act, 1872",
                        "section": "Section 73 (Actual Loss) & Section 74 (Liquidated Damages)",
                        "authority": "Supreme Court of India (Hadley v. Baxendale & Kailash Nath Associates)",
                        "summary": "Party suffering breach is entitled to compensation for loss naturally arising in the usual course of things. Section 74 permits reasonable compensation up to penalty ceiling.",
                    },
                    {
                        "act": "Specific Relief Act, 1963",
                        "section": "Section 10 (as amended 2018)",
                        "authority": "Law Commission of India",
                        "summary": "Specific performance of contract is now mandatory and enforceable by courts subject only to statutory exceptions under Section 14 and 16.",
                    },
                ],
                "key_rights": [
                    "Right to claim compensatory damages for proven direct financial losses.",
                    "Right to compel specific performance where monetary compensation is inadequate.",
                    "Right to rescission and restitution of benefits conferred under breached agreement.",
                ],
                "procedure": [
                    "Issue formal Legal Notice through advocate stipulating breach, demanding remedy within 15 days.",
                    "Calculate claim value and preserve contracts, email exchanges, invoices, and delivery receipts.",
                    "File commercial or civil suit before competent civil court before limitation expires (usually 3 years).",
                ],
                "sample_question": "What is the difference between liquidated damages and penalty clauses under Section 74 of the Indian Contract Act?",
            },
            {
                "id": "injunctions-interim-relief",
                "title": "Temporary & Permanent Injunctions",
                "summary": "Restraining orders preventing third parties from alienating property, causing damage, or violating legal rights.",
                "verified_statutes": [
                    {
                        "act": "Code of Civil Procedure, 1908",
                        "section": "Order XXXIX, Rules 1 & 2",
                        "authority": "Supreme Court of India (Dalpat Kumar v. Prahlad Singh)",
                        "summary": "Grant of temporary injunction requires establishing three conjunctive pillars: (1) Prima facie case, (2) Balance of convenience, and (3) Irreparable loss or injury.",
                    },
                    {
                        "act": "Specific Relief Act, 1963",
                        "section": "Sections 37, 38 & 39",
                        "authority": "High Courts of India",
                        "summary": "Governs perpetual and mandatory injunctions to prevent the breach of an obligation existing in favor of the plaintiff.",
                    },
                ],
                "key_rights": [
                    "Right to status quo order preventing unauthorized construction, demolition, or sale during pendency of lawsuit.",
                    "Right to seek ex-parte emergency injunction in cases of imminent irreversible prejudice.",
                    "Disobedience of injunction order punishable with civil imprisonment up to 3 months under Order XXXIX Rule 2A.",
                ],
                "procedure": [
                    "File civil plaint along with interlocutory application (IA) under Order XXXIX Rules 1 & 2.",
                    "Attach prima facie evidence of title, lawful possession, or legal entitlement.",
                    "Argue balance of convenience before court; if ex-parte order granted, comply with mandatory Rule 3 delivery notice.",
                ],
                "sample_question": "What three statutory tests must a plaintiff satisfy to obtain a temporary injunction under Order XXXIX of CPC?",
            },
            {
                "id": "summary-suits-debt-recovery",
                "title": "Summary Suits for Money Recovery & Promissory Notes",
                "summary": "Expedited civil court procedure for debts arising from written contracts, bills of exchange, or cheques.",
                "verified_statutes": [
                    {
                        "act": "Code of Civil Procedure, 1908",
                        "section": "Order XXXVII, Rules 1-7",
                        "authority": "Supreme Court of India (IDBI Trusteeship Services v. Hubtown Ltd)",
                        "summary": "Special expedited procedure where defendant cannot defend suit as a matter of right; defendant must apply for Leave to Defend within 10 days of summons.",
                    },
                    {
                        "act": "Limitation Act, 1963",
                        "section": "Schedule Articles 19, 21, 35",
                        "authority": "Supreme Court of India",
                        "summary": "Three-year limitation period for debt recovery suits running from date loan was made or demand was refused.",
                    },
                ],
                "key_rights": [
                    "Right to swift judgment without full lengthy trial if defendant raises a sham or moonshine defense.",
                    "Court may direct defendant to deposit partial claim amount as condition for granting leave to defend.",
                ],
                "procedure": [
                    "Serve formal statutory demand notice giving 15 days to settle unpaid debt.",
                    "File Summary Suit under Order XXXVII in competent Civil Court or Commercial Court.",
                    "Court serves summons for judgment; defendant must file Leave to Defend application within 10 days.",
                ],
                "sample_question": "How does a Summary Suit under Order XXXVII of CPC provide faster recovery of outstanding commercial debts?",
            },
        ],
    },
    {
        "id": "cybercrime",
        "name": "Cybercrime Law",
        "icon": "💻",
        "tagline": "Financial fraud, phishing, identity theft, data privacy, and online harassment",
        "description": "Specialized legal frameworks under the Information Technology Act, 2000 and Digital Personal Data Protection Act (DPDPA), 2023, covering unauthorized banking fraud, digital identity theft, non-consensual image abuse, and data breaches.",
        "governing_statutes": [
            "Information Technology Act, 2000 (Act No. 21 of 2000 as amended)",
            "Digital Personal Data Protection Act, 2023 (DPDPA)",
            "Information Technology (Intermediary Guidelines) Rules, 2021",
            "Bharatiya Nyaya Sanhita, 2023 (Section 316, 318, 78)",
        ],
        "topics": [
            {
                "id": "financial-cyber-fraud-upi",
                "title": "Financial Cyber Fraud, Phishing & UPI Scams",
                "summary": "Immediate remedies when victim of unauthorized bank withdrawals, OTP fraud, clone SIM cards, or spoofed portals.",
                "verified_statutes": [
                    {
                        "act": "Information Technology Act, 2000",
                        "section": "Section 43 (Penalty for damage to computer system) & Section 66D (Cheating by personation)",
                        "authority": "Indian Computer Emergency Response Team (CERT-In)",
                        "summary": "Section 66D penalizes cheating by personation using computer resources with imprisonment up to 3 years and fine up to ₹1 Lakh. Section 43 mandates civil damages.",
                    },
                    {
                        "act": "Reserve Bank of India Circular on Customer Protection",
                        "section": "RBI/2017-18/15 DBR.No.Leg.BC.78/09.07.005/2017-18",
                        "authority": "Reserve Bank of India",
                        "summary": "Zero liability for customer if unauthorized transaction occurs through contributory negligence of bank or third-party breach reported within 3 working days.",
                    },
                ],
                "key_rights": [
                    "Zero Liability Principle: Customer has zero liability when unauthorized electronic transaction is reported to bank within 3 working days.",
                    "Limited Liability: If reported within 4 to 7 working days, maximum customer liability is capped (e.g. ₹10,000 for standard savings accounts).",
                    "Right to invoke Golden Hour protocol via 1930 Cyber Fraud Helpline to freeze beneficiary transaction nodes.",
                ],
                "procedure": [
                    "Call the National Cyber Crime Helpline '1930' immediately to trigger inter-bank lien marking.",
                    "Register formal complaint online at cybercrime.gov.in and obtain National Crime Record acknowledgement number.",
                    "Notify bank in writing within 24-72 hours to claim RBI zero-liability protection.",
                    "If bank refuses reimbursement after 30 days, file complaint with the RBI Integrated Banking Ombudsman.",
                ],
                "sample_question": "What is the RBI zero-liability policy for unauthorized UPI or credit card fraud if reported within 3 days?",
            },
            {
                "id": "cyber-stalking-harassment",
                "title": "Online Harassment, Stalking & Obscenity Safeguards",
                "summary": "Protections against morphing, non-consensual image sharing, digital blackmail, and persistent online threats.",
                "verified_statutes": [
                    {
                        "act": "Information Technology Act, 2000",
                        "section": "Section 66E (Privacy Violation) & Section 67/67A (Transmitting Obscene Material)",
                        "authority": "Ministry of Electronics & Information Technology (MeitY)",
                        "summary": "Capturing or transmitting images of private area without consent punishable with imprisonment up to 3 years or fine up to ₹2 Lakhs. Section 67A carries up to 5 years imprisonment.",
                    },
                    {
                        "act": "Bharatiya Nyaya Sanhita, 2023",
                        "section": "Section 78 BNS (Stalking)",
                        "authority": "Supreme Court of India",
                        "summary": "Monitoring email, social media, or internet activity of woman despite clear indication of disinterest constitutes criminal stalking.",
                    },
                ],
                "key_rights": [
                    "Right to have non-consensual sexually explicit content removed by social media platforms within 24 hours of reporting.",
                    "Complainants can report anonymously under the 'Report Women/Child Related Crime' section on cybercrime.gov.in.",
                    "Police duty to maintain strict confidentiality of victim's personal data during electronic investigation.",
                ],
                "procedure": [
                    "Capture screenshots, profile URLs, headers, and time-stamped chat logs before blocking or reporting account.",
                    "File complaint on the National Cyber Crime Reporting Portal (cybercrime.gov.in).",
                    "Serve takedown request to intermediary platform's Grievance Officer citing IT Intermediary Rules Rule 3(2)(b).",
                    "Lodge FIR at nearest Cyber Crime Police Station.",
                ],
                "sample_question": "What legal action can be taken against non-consensual image sharing or online blackmail under the IT Act?",
            },
            {
                "id": "dpdpa-data-privacy-rights",
                "title": "Digital Personal Data Protection Act (DPDPA) Rights",
                "summary": "User consent autonomy, data principal rights, grievance mechanisms, and corporate penalties for data leaks.",
                "verified_statutes": [
                    {
                        "act": "Digital Personal Data Protection Act, 2023",
                        "section": "Sections 4, 6, 11, 12, 13 & 33",
                        "authority": "Data Protection Board of India (DPBI)",
                        "summary": "Mandates processing personal data solely with verifiable consent for specified lawful purposes. Empowers Data Protection Board to levy penalties up to ₹250 Crores for significant data breaches.",
                    },
                ],
                "key_rights": [
                    "Right to access summary of personal data being processed and identities of third parties with whom data is shared.",
                    "Right to correction, completion, and erasure of personal data that is no longer necessary for purpose.",
                    "Right of grievance redressal with Data Fiduciary before escalating to Data Protection Board.",
                    "Right to nominate another individual to exercise data rights in event of death or incapacity.",
                ],
                "procedure": [
                    "Submit formal data subject access or erasure request to company's Data Protection Officer (DPO).",
                    "If unaddressed or dissatisfied after exhausting fiduciary grievance process, file complaint before Data Protection Board.",
                    "Board conducts inquiry under principles of natural justice and issues legally binding compliance directions.",
                ],
                "sample_question": "What rights do citizens have over their personal data and corporate data breaches under DPDPA 2023?",
            },
        ],
    },
]

_TRANSLATION_CACHE: dict[tuple[str, str], tuple[dict, str]] = {}


def _category_description_content(category: dict) -> dict:
    return {
        "category": {
            "name": category["name"],
            "tagline": category["tagline"],
            "description": category["description"],
        },
        "topics": [],
    }


def _topic_translation_content(topic: dict) -> dict:
    return {
        "topic": {
            "title": topic["title"],
            "summary": topic["summary"],
            "sample_question": topic["sample_question"],
            "key_rights": topic["key_rights"],
            "procedure": topic["procedure"],
            "statute_summaries": [
                statute["summary"] for statute in topic["verified_statutes"]
            ],
        },
    }


def _localize_category(category: dict, language: str) -> dict:
    localized = deepcopy(category)
    localized["language"] = language
    localized["translation_status"] = "complete"
    if language == "en":
        return localized

    cache_key = (category["id"], language)
    try:
        translated, models = _TRANSLATION_CACHE.get(cache_key, (None, None))
        if translated is None:
            deadline = time.monotonic() + KNOWLEDGE_CATEGORY_TRANSLATION_DEADLINE_SECONDS

            def translate(content: dict) -> tuple[dict, str]:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise AIProvidersUnavailable(
                        f"The {LANGUAGE_NAMES[language]} translation exceeded its time limit."
                    )
                return translate_knowledge_content(
                    content,
                    language,
                    local_timeout_seconds=remaining,
                )

            translated, models = {}, []
            category_translation, model = translate(_category_description_content(category))
            translated["category"] = category_translation["category"]
            models.append(model)
            translated["topics"] = []
            for topic in category["topics"]:
                topic_translation, model = translate(_topic_translation_content(topic))
                translated["topics"].append(topic_translation["topic"])
                models.append(model)
            models = list(dict.fromkeys(models))
            _TRANSLATION_CACHE[cache_key] = (translated, models)
        translated_category = translated["category"]
        localized.update(translated_category)
        for topic, translated_topic in zip(localized["topics"], translated["topics"]):
            topic.update({
                key: translated_topic[key]
                for key in (
                    "title",
                    "summary",
                    "sample_question",
                    "key_rights",
                    "procedure",
                )
            })
            for statute, translated_summary in zip(
                topic["verified_statutes"],
                translated_topic["statute_summaries"],
            ):
                statute["summary"] = translated_summary
        if language == "sa":
            localized["translation_status"] = "unverified"
            localized["translation_notice"] = (
                "The Sanskrit output is generated, but its distinction from Hindi "
                "cannot be reliably verified by the current language check."
            )
        return localized
    except AIProvidersUnavailable:
        logger.exception(
            "Knowledge Base translation incomplete category=%s language=%s",
            category["id"],
            language,
        )
        localized["language"] = "en"
        localized["translation_status"] = "incomplete"
        localized["translation_notice"] = (
            f"The {LANGUAGE_NAMES[language]} translation is unavailable; "
            "English source content is shown and has not been translated."
        )
        return localized


def _localize_category_metadata(categories: list[dict], language: str) -> list[dict]:
    if language == "en":
        return [
            {
                **deepcopy(category),
                "topics": [],
                "topic_count": len(category["topics"]),
                "language": "en",
                "translation_status": "complete",
            }
            for category in categories
        ]

    cache_key = ("__category_metadata__", language)
    try:
        translated, model = _TRANSLATION_CACHE.get(cache_key, (None, None))
        if translated is None:
            source = {
                "categories": [
                    {
                        "name": category["name"],
                        "tagline": category["tagline"],
                        "description": category["description"],
                    }
                    for category in categories
                ],
            }
            translated, model = translate_knowledge_content(source, language)
            _TRANSLATION_CACHE[cache_key] = (translated, model)
        localized_categories = []
        for category, content in zip(categories, translated["categories"]):
            localized = {
                **deepcopy(category),
                **content,
                "topics": [],
                "topic_count": len(category["topics"]),
                "language": language,
                "translation_status": "unverified" if language == "sa" else "complete",
            }
            localized_categories.append(localized)
        return localized_categories
    except AIProvidersUnavailable:
        logger.exception("Knowledge Base category-name translation incomplete language=%s", language)
        return [
            {
                **deepcopy(category),
                "topics": [],
                "topic_count": len(category["topics"]),
                "language": "en",
                "translation_status": "incomplete",
                "translation_notice": (
                    f"The {LANGUAGE_NAMES[language]} translation is unavailable; "
                    "English source content is shown and has not been translated."
                ),
            }
            for category in categories
        ]


def _requested_language():
    language = request.args.get("language", "en")
    if language not in SUPPORTED_LANGUAGES:
        return None
    return language


@knowledge_bp.get("/api/knowledge", strict_slashes=False)
@knowledge_bp.get("/api/knowledge/", strict_slashes=False)
@knowledge_bp.get("/api/knowledge/categories", strict_slashes=False)
@knowledge_bp.get("/api/knowledge/categories/", strict_slashes=False)
@knowledge_bp.get("/api/knowledge-base", strict_slashes=False)
@knowledge_bp.get("/api/knowledge-base/", strict_slashes=False)
@knowledge_bp.get("/api/knowledge-base/categories", strict_slashes=False)
@knowledge_bp.get("/api/knowledge-base/categories/", strict_slashes=False)
@knowledge_bp.get("/api/knowledge/search", strict_slashes=False)
def get_categories():
    """Return all knowledge base categories with structured legal topics."""
    language = _requested_language()
    if language is None:
        return jsonify({"status": "error", "message": "Unsupported language."}), 400
    query = request.args.get("q", "").strip().lower()
    category_filter = request.args.get("category", "").strip().lower()
    metadata_only = request.args.get("metadata_only", "").lower() in {"1", "true", "yes"}

    filtered = []
    for cat in KNOWLEDGE_CATEGORIES:
        if category_filter and cat["id"] != category_filter:
            continue

        topics = cat.get("topics", [])
        if query:
            matching_topics = []
            for topic in topics:
                matches_title = query in topic["title"].lower()
                matches_summary = query in topic["summary"].lower()
                matches_statutes = any(
                    query in s.get("act", "").lower()
                    or query in s.get("section", "").lower()
                    or query in s.get("summary", "").lower()
                    for s in topic.get("verified_statutes", [])
                )
                matches_rights = any(query in r.lower() for r in topic.get("key_rights", []))
                if matches_title or matches_summary or matches_statutes or matches_rights:
                    matching_topics.append(topic)
            if matching_topics or query in cat["name"].lower() or query in cat["description"].lower():
                cat_copy = dict(cat)
                cat_copy["topics"] = matching_topics if matching_topics else topics
                filtered.append(cat_copy)
        else:
            filtered.append(cat)

    localized_categories = (
        _localize_category_metadata(filtered, language)
        if metadata_only
        else [_localize_category(category, language) for category in filtered]
    )
    translation_status = (
        "incomplete"
        if any(category["translation_status"] == "incomplete" for category in localized_categories)
        else "unverified"
        if any(category["translation_status"] == "unverified" for category in localized_categories)
        else "complete"
    )

    return jsonify({
        "status": "success",
        "total_categories": len(localized_categories),
        "language": language,
        "translation_status": translation_status,
        "categories": localized_categories,
    }), 200


@knowledge_bp.get("/api/knowledge/categories/<category_id>", strict_slashes=False)
@knowledge_bp.get("/api/knowledge-base/categories/<category_id>", strict_slashes=False)
@knowledge_bp.get("/api/knowledge/<category_id>", strict_slashes=False)
def get_category_by_id(category_id: str):
    """Return a single category and its structured topics."""
    cat = next((c for c in KNOWLEDGE_CATEGORIES if c["id"] == category_id.lower()), None)
    if not cat:
        return jsonify({"status": "error", "message": "Knowledge category not found."}), 404
    language = _requested_language()
    if language is None:
        return jsonify({"status": "error", "message": "Unsupported language."}), 400
    return jsonify({
        "status": "success",
        "language": language,
        "category": _localize_category(cat, language),
    }), 200


@knowledge_bp.get("/api/knowledge/topics/<topic_id>", strict_slashes=False)
@knowledge_bp.get("/api/knowledge-base/topics/<topic_id>", strict_slashes=False)
@knowledge_bp.get("/api/knowledge/topic/<topic_id>", strict_slashes=False)
def get_topic_by_id(topic_id: str):
    """Return a single topic across all categories."""
    for cat in KNOWLEDGE_CATEGORIES:
        for topic in cat.get("topics", []):
            if topic["id"] == topic_id:
                language = _requested_language()
                if language is None:
                    return jsonify({"status": "error", "message": "Unsupported language."}), 400
                localized_category = _localize_category(cat, language)
                localized_topic = next(
                    item for item in localized_category["topics"]
                    if item["id"] == topic_id
                )
                return jsonify({
                    "status": "success",
                    "language": language,
                    "translation_status": localized_category["translation_status"],
                    "category": {
                        "id": localized_category["id"],
                        "name": localized_category["name"],
                        "icon": localized_category["icon"],
                    },
                    "topic": localized_topic,
                }), 200
    return jsonify({"status": "error", "message": "Legal topic not found."}), 404
