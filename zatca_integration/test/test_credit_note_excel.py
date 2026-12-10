"""Credit Note References Excel import behind the Company button.

Pure unit tests (no site/DB): the parser consumes plain row lists, exactly what
``frappe.utils.xlsxutils.read_xlsx_file_from_attached_file`` returns.
"""

import unittest
from types import SimpleNamespace
from unittest import mock

import frappe

from zatca_integration.customization import company as company_module
from zatca_integration.customization.company import (
    clean_excel_cell,
    extract_references,
    normalize_header,
)

TITLE_ROW = ("CREDIT NOTE REPORT TO SUBMIT IN ERPNEXT",)
DATA_HEADER = ("ERP NEXTInvoice No", "Posting Date", "Customer Name", "Matched Invoice No")


class TestNormalizeHeader(unittest.TestCase):
    def test_known_spellings_collapse_to_the_same_key(self):
        for raw in (
            "ERP NEXTInvoice No",
            "ERPNext Invoice No",
            "ERPNextINvoiceno",
            " erpnextinvoiceno ",
        ):
            self.assertEqual(normalize_header(raw), "erpnextinvoiceno", raw)

    def test_matched_invoice_header_is_not_confused_with_its_date(self):
        self.assertEqual(normalize_header("Matched Invoice No"), "matchedinvoiceno")
        self.assertNotIn(normalize_header("Matched Invoice Date"), ("matchedinvoiceno",))


class TestCleanExcelCell(unittest.TestCase):
    def test_integral_numbers_do_not_gain_a_decimal_suffix(self):
        self.assertEqual(clean_excel_cell(420864), "420864")
        self.assertEqual(clean_excel_cell(420864.0), "420864")

    def test_external_references_are_trimmed(self):
        self.assertEqual(
            clean_excel_cell(" 105/105P001/ISI/26/03/00001795 "),
            "105/105P001/ISI/26/03/00001795",
        )

    def test_empty_cells(self):
        self.assertEqual(clean_excel_cell(None), "")
        self.assertEqual(clean_excel_cell("   "), "")


class TestExtractReferences(unittest.TestCase):
    def test_header_is_found_below_the_title_row(self):
        rows = [TITLE_ROW, DATA_HEADER, ("ACC-SINV-2026-02633", None, "Customer", 420864)]
        self.assertEqual(extract_references(rows), {"ACC-SINV-2026-02633": ["420864"]})

    def test_repeated_credit_note_collects_every_match_in_file_order(self):
        rows = [
            DATA_HEADER,
            ("ACC-SINV-2026-02629", None, "Customer", 419077),
            ("ACC-SINV-2026-02629", None, "Customer", 420895),
            ("ACC-SINV-2026-02629", None, "Customer", 418471),
            ("ACC-SINV-2026-02633", None, "Customer", 420864),
        ]
        self.assertEqual(
            extract_references(rows),
            {
                "ACC-SINV-2026-02629": ["419077", "420895", "418471"],
                "ACC-SINV-2026-02633": ["420864"],
            },
        )

    def test_external_references_and_duplicates_are_kept_once(self):
        rows = [
            DATA_HEADER,
            ("ACC-SINV-2026-02621", None, "Customer", "105/105P001/ISI/26/03/00001795"),
            ("ACC-SINV-2026-02621", None, "Customer", "105/105P001/ISI/26/03/00001795"),
            ("ACC-SINV-2026-02621", None, "Customer", 420274),
        ]
        self.assertEqual(
            extract_references(rows),
            {"ACC-SINV-2026-02621": ["105/105P001/ISI/26/03/00001795", "420274"]},
        )

    def test_multiple_matches_in_one_cell_are_split(self):
        rows = [
            DATA_HEADER,
            ("ACC-SINV-2026-02621", None, "Customer", "420274, 421339;421557\n417159"),
        ]
        self.assertEqual(
            extract_references(rows),
            {"ACC-SINV-2026-02621": ["420274", "421339", "421557", "417159"]},
        )

    def test_incomplete_rows_are_ignored(self):
        rows = [
            DATA_HEADER,
            (None, None, "Customer", 421339),
            ("ACC-SINV-2026-02621", None, "Customer", None),
            ("ACC-SINV-2026-02633", None, "Customer", 420864),
            (),
        ]
        self.assertEqual(extract_references(rows), {"ACC-SINV-2026-02633": ["420864"]})

    def test_missing_reference_columns_raise(self):
        # frappe.throw needs a bound request/site; patch it so the failure path
        # of the parser can be checked without a bench site.
        with mock.patch(
            "zatca_integration.customization.company.frappe.throw",
            side_effect=frappe.ValidationError("Could not find the reference columns"),
        ):
            with self.assertRaises(frappe.ValidationError):
                extract_references([("Some", "Other"), ("Data", "Rows")])


def invoice(name, *, is_return=1, docstatus=0, company="Test Company", custom_cn_ref=""):
    return SimpleNamespace(
        name=name,
        is_return=is_return,
        docstatus=docstatus,
        company=company,
        custom_cn_ref=custom_cn_ref,
    )


class TestUpdateCreditNoteReferencesFromExcel(unittest.TestCase):
    """Runs the whitelisted endpoint with a stub frappe, no site/DB involved."""

    def run_update(self, rows, invoices, overwrite_existing=1):
        fake_frappe = mock.MagicMock()
        fake_frappe.db.exists.return_value = True
        fake_frappe.has_permission.return_value = True
        fake_frappe.get_doc.return_value = SimpleNamespace(file_name="matching.xlsx")
        fake_frappe.db.get_value.side_effect = lambda doctype, name, fields=None, as_dict=False: (
            invoices.get(name)
        )
        written = []

        def set_value(doctype, name, field, value, **kwargs):
            written.append((name, field, value))

        fake_frappe.db.set_value.side_effect = set_value

        with (
            mock.patch.object(company_module, "frappe", fake_frappe),
            mock.patch.object(
                company_module, "read_xlsx_file_from_attached_file", return_value=rows
            ),
        ):
            result = company_module.update_credit_note_references_from_excel(
                company="Test Company",
                file_url="/private/files/matching.xlsx",
                overwrite_existing=overwrite_existing,
            )

        return result, written

    def test_draft_credit_notes_get_all_of_their_matched_invoices(self):
        rows = [
            DATA_HEADER,
            ("ACC-SINV-2026-0001", None, "Customer", 420864),
            ("ACC-SINV-2026-0001", None, "Customer", 420895),
            ("ACC-SINV-2026-0002", None, "Customer", 420274),
        ]
        invoices = {
            "ACC-SINV-2026-0001": invoice("ACC-SINV-2026-0001"),
            "ACC-SINV-2026-0002": invoice("ACC-SINV-2026-0002"),
        }

        result, written = self.run_update(rows, invoices)

        self.assertEqual(result["credit_notes_in_file"], 2)
        self.assertEqual(
            result["updated"],
            [
                {"name": "ACC-SINV-2026-0001", "custom_cn_ref": "420864, 420895"},
                {"name": "ACC-SINV-2026-0002", "custom_cn_ref": "420274"},
            ],
        )
        self.assertEqual(
            written,
            [
                ("ACC-SINV-2026-0001", "custom_cn_ref", "420864, 420895"),
                ("ACC-SINV-2026-0002", "custom_cn_ref", "420274"),
            ],
        )
        self.assertEqual(result["skipped"], [])

    def test_submitted_missing_and_foreign_credit_notes_are_skipped(self):
        rows = [
            DATA_HEADER,
            ("ACC-SINV-2026-0001", None, "Customer", 420864),
            ("ACC-SINV-2026-0002", None, "Customer", 420274),
            ("ACC-SINV-2026-0003", None, "Customer", 421339),
            ("ACC-SINV-2026-0004", None, "Customer", 421557),
        ]
        invoices = {
            "ACC-SINV-2026-0001": invoice("ACC-SINV-2026-0001", docstatus=1),
            "ACC-SINV-2026-0002": invoice("ACC-SINV-2026-0002", is_return=0),
            "ACC-SINV-2026-0003": invoice("ACC-SINV-2026-0003", company="Other Company"),
        }

        result, written = self.run_update(rows, invoices)

        self.assertEqual(result["updated"], [])
        self.assertEqual(written, [])
        self.assertEqual(
            [(row["name"], row["reason"]) for row in result["skipped"]],
            [
                ("ACC-SINV-2026-0001", "Credit note is not a draft"),
                ("ACC-SINV-2026-0002", "Sales Invoice is not a credit note"),
                ("ACC-SINV-2026-0003", "Credit note belongs to another company (Other Company)"),
                ("ACC-SINV-2026-0004", "Sales Invoice not found"),
            ],
        )

    def test_existing_references_are_kept_when_overwrite_is_off(self):
        rows = [
            DATA_HEADER,
            ("ACC-SINV-2026-0001", None, "Customer", 420864),
            ("ACC-SINV-2026-0002", None, "Customer", 420274),
        ]
        invoices = {
            "ACC-SINV-2026-0001": invoice("ACC-SINV-2026-0001", custom_cn_ref="MANUAL-REF"),
            "ACC-SINV-2026-0002": invoice("ACC-SINV-2026-0002", custom_cn_ref="420274"),
        }

        result, written = self.run_update(rows, invoices, overwrite_existing=0)

        self.assertEqual(written, [])
        self.assertEqual(result["unchanged"], ["ACC-SINV-2026-0002"])
        self.assertEqual(
            [(row["name"], row["reason"]) for row in result["skipped"]],
            [("ACC-SINV-2026-0001", "Already has Credit Note References")],
        )
