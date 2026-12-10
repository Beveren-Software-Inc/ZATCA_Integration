# Copyright (c) 2026, Beveren Software and contributors
# For license information, please see license.txt
"""Company actions used by public/js/company.js."""

import re

import frappe
from frappe import _
from frappe.utils import cint, cstr
from frappe.utils.xlsxutils import read_xlsx_file_from_attached_file

CREDIT_NOTE_REFERENCE_FIELD = "custom_cn_ref"

# Header names seen in the ZATCA matching exports ("ERP NEXTInvoice No",
# "ERPNext Invoice No", "Matched Invoice No", ...), normalised to lower-case
# alphanumerics before matching.
CREDIT_NOTE_HEADERS = ("erpnextinvoiceno", "erpnextinvoice", "erpnextinvoicenumber")
MATCHED_INVOICE_HEADERS = ("matchedinvoiceno", "matchedinvoice", "matchedinvoicenumber")

# Matched invoice numbers can be typed as a list; "/" is kept because external
# references such as 105/105P001/ISI/26/03/00001795 contain it.
REFERENCE_SEPARATORS = re.compile(r"[,;\r\n]+")


def normalize_header(value: str) -> str:
    """Lower-case header with spaces/punctuation removed."""
    return "".join(character for character in cstr(value).lower() if character.isalnum())


def clean_excel_cell(value) -> str:
    """Convert an Excel cell value to a trimmed string, avoiding "420864.0"."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if value.is_integer():
            return str(int(value))
        return cstr(value)
    return cstr(value).strip()


def find_reference_columns(rows: list) -> tuple[int, int, int]:
    """Return (header_row_index, credit_note_column, matched_invoice_column)."""
    for row_index, row in enumerate(rows):
        credit_note_column = None
        matched_invoice_column = None
        for column_index, cell in enumerate(row):
            header = normalize_header(cell)
            if not header:
                continue
            if header in CREDIT_NOTE_HEADERS:
                credit_note_column = column_index
            elif header in MATCHED_INVOICE_HEADERS:
                matched_invoice_column = column_index
        if credit_note_column is not None and matched_invoice_column is not None:
            return row_index, credit_note_column, matched_invoice_column

    frappe.throw(
        _(
            "Could not find the 'ERP NEXTInvoice No' and 'Matched Invoice No' columns in the "
            "uploaded file."
        )
    )


def cell_at(row: list, column: int) -> str:
    if column >= len(row):
        return ""
    return clean_excel_cell(row[column])


def extract_references(rows: list) -> dict[str, list[str]]:
    """Map each credit note to its unique matched invoice numbers, in file order."""
    header_row, credit_note_column, matched_invoice_column = find_reference_columns(rows)

    references: dict[str, list[str]] = {}
    seen: dict[str, set] = {}

    for row in rows[header_row + 1 :]:
        if not row:
            continue

        credit_note = cell_at(row, credit_note_column)
        matched_invoice = cell_at(row, matched_invoice_column)
        if not credit_note or not matched_invoice:
            continue

        bucket = references.setdefault(credit_note, [])
        seen_in_bucket = seen.setdefault(credit_note, set())
        for reference in REFERENCE_SEPARATORS.split(matched_invoice):
            reference = reference.strip()
            if not reference or reference.casefold() in seen_in_bucket:
                continue
            seen_in_bucket.add(reference.casefold())
            bucket.append(reference)

    return {credit_note: matches for credit_note, matches in references.items() if matches}


@frappe.whitelist(methods=["POST"])
def update_credit_note_references_from_excel(company: str, file_url: str, overwrite_existing=1):
    """Set the Credit Note References of every draft credit note listed in an Excel file.

    The file needs an "ERP NEXTInvoice No" (credit note) column and a
    "Matched Invoice No" column. A credit note may appear on several rows; all
    its matched invoice numbers are collected into one comma separated value.
    """
    if not company or not frappe.db.exists("Company", company):
        frappe.throw(_("Please open a saved Company before updating credit notes."))

    if not frappe.has_permission("Sales Invoice", "write"):
        frappe.throw(
            _("You do not have permission to update Sales Invoices."), frappe.PermissionError
        )

    if not file_url:
        frappe.throw(_("Please upload the Excel file with the matched invoices."))

    file = frappe.get_doc("File", {"file_url": file_url})
    file_name = cstr(file.file_name)
    if not file_name.lower().endswith(".xlsx"):
        frappe.throw(_("Please upload an .xlsx file (the uploaded file is {0}).").format(file_name))

    rows = read_xlsx_file_from_attached_file(file_url=file_url)
    if not rows:
        frappe.throw(_("The uploaded file is empty."))

    references = extract_references(rows)
    overwrite_existing = cint(overwrite_existing)

    updated: list[dict] = []
    unchanged: list[str] = []
    skipped: list[dict] = []

    for credit_note, matched_invoices in references.items():
        invoice = frappe.db.get_value(
            "Sales Invoice",
            credit_note,
            ["name", "is_return", "docstatus", "company", "custom_cn_ref"],
            as_dict=True,
        )

        if not invoice:
            skipped.append({"name": credit_note, "reason": _("Sales Invoice not found")})
            continue
        if not cint(invoice.is_return):
            skipped.append({"name": credit_note, "reason": _("Sales Invoice is not a credit note")})
            continue
        if cint(invoice.docstatus) != 0:
            skipped.append({"name": credit_note, "reason": _("Credit note is not a draft")})
            continue
        if invoice.company != company:
            skipped.append(
                {
                    "name": credit_note,
                    "reason": _("Credit note belongs to another company ({0})").format(
                        invoice.company
                    ),
                }
            )
            continue

        new_reference = ", ".join(matched_invoices)
        current_reference = cstr(invoice.custom_cn_ref).strip()
        if current_reference == new_reference:
            unchanged.append(credit_note)
            continue
        if current_reference and not overwrite_existing:
            skipped.append({"name": credit_note, "reason": _("Already has Credit Note References")})
            continue

        frappe.db.set_value(
            "Sales Invoice",
            credit_note,
            CREDIT_NOTE_REFERENCE_FIELD,
            new_reference,
            update_modified=True,
        )
        updated.append({"name": credit_note, "custom_cn_ref": new_reference})

    frappe.logger("zatca_integration").info(
        "Credit Note References from Excel: company=%s updated=%s unchanged=%s skipped=%s file=%s",
        company,
        len(updated),
        len(unchanged),
        len(skipped),
        file_url,
    )

    return {
        "company": company,
        "credit_notes_in_file": len(references),
        "updated": updated,
        "unchanged": unchanged,
        "skipped": skipped,
    }
