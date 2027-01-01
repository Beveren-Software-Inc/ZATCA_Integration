import unittest
from unittest.mock import patch

import frappe

from zatca_integration.common_util import (
    is_zatca_submission_skipped,
    validate_sales_invoice,
)


def _invoice(**kwargs):
    """Minimal Sales Invoice stand-in for the before_submit validation."""
    doc = frappe._dict(
        doctype="Sales Invoice",
        company="Test Company",
        taxes_and_charges="VAT 15%",
        is_return=0,
        return_against=None,
        custom_cn_ref=None,
        custom_is_zatca_test=0,
        custom_skip_zatca_submission=0,
    )
    doc.update(kwargs)
    return doc


def _company(zatca_enabled):
    return frappe._dict(custom_enable_zatca_e_invoicing=zatca_enabled)


class TestSkipZatcaSubmission(unittest.TestCase):
    """Sales Invoices kept out of the ZATCA flow must not be validated for it."""

    def test_invoice_with_skip_ticked_is_skipped(self):
        self.assertTrue(is_zatca_submission_skipped(_invoice(custom_skip_zatca_submission=1)))

    @patch("frappe.get_cached_doc", return_value=_company(1))
    def test_invoice_without_skip_ticked_is_not_skipped(self, _cached_doc):
        self.assertFalse(is_zatca_submission_skipped(_invoice()))

    @patch("frappe.get_cached_doc", return_value=_company(0))
    def test_invoice_of_company_with_zatca_disabled_is_skipped(self, _cached_doc):
        self.assertTrue(is_zatca_submission_skipped(_invoice()))

    @patch("frappe.get_cached_doc", return_value=_company(0))
    def test_zatca_test_invoice_is_not_skipped(self, _cached_doc):
        self.assertFalse(is_zatca_submission_skipped(_invoice(custom_is_zatca_test=1)))

    @patch("frappe.get_cached_doc", return_value=_company(1))
    def test_credit_note_without_reference_is_blocked_when_zatca_enabled(self, _cached_doc):
        with self.assertRaises(frappe.ValidationError):
            validate_sales_invoice(_invoice(is_return=1), None)

    @patch("frappe.get_cached_doc", return_value=_company(1))
    def test_credit_note_with_skip_ticked_is_allowed(self, _cached_doc):
        validate_sales_invoice(_invoice(is_return=1, custom_skip_zatca_submission=1), None)

    @patch("frappe.get_cached_doc", return_value=_company(0))
    def test_credit_note_of_company_with_zatca_disabled_is_allowed(self, _cached_doc):
        validate_sales_invoice(_invoice(is_return=1), None)

    @patch("frappe.get_cached_doc", return_value=_company(1))
    def test_credit_note_with_reference_is_allowed(self, _cached_doc):
        validate_sales_invoice(_invoice(is_return=1, return_against="SINV-0001"), None)
        validate_sales_invoice(_invoice(is_return=1, custom_cn_ref="SINV-0001"), None)
