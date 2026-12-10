// Regression checks for the "Credit Note References" (custom_cn_ref) handling
// in public/js/sales_invoice.js. Manual references typed on a credit note must
// survive a save, while references picked in the Credit Details table are still
// added automatically. Runs without a browser or a bench site:
//
//   node zatca_integration/test/js/test_credit_note_references.js
//
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const code = fs.readFileSync(
  path.join(__dirname, "..", "..", "public", "js", "sales_invoice.js"),
  "utf8"
);

const handlers = {};

const context = {
  console,
  frappe: {
    ui: {
      form: {
        on(doctype, handler) {
          handlers[doctype] = handler;
        },
      },
    },
    call(opts) {
      // Company flags: ZATCA on, multi-invoice credit note off.
      if (opts && typeof opts.callback === "function") {
        opts.callback({
          message: {
            custom_enable_zatca_e_invoicing: 1,
            custom_enable_multisales_invoice_on_credit_note: 0,
            custom_generate_pdf3a_through: "",
          },
        });
      }
    },
    datetime: {},
  },
};

vm.createContext(context);
vm.runInContext(code, context, { filename: "sales_invoice.js" });

function assert(cond, msg) {
  if (!cond) throw new Error("FAIL: " + msg);
}

function makeFrm(doc) {
  const frm = {
    doc,
    set_value_calls: [],
    toggles: [],
    fields_dict: {},
    set_value(fieldname, value) {
      frm.set_value_calls.push([fieldname, value]);
      frm.doc[fieldname] = value;
    },
    toggle_display(fieldname, show) {
      frm.toggles.push([fieldname, show]);
    },
    trigger() {},
    add_custom_button() {},
    reload_doc() {},
  };
  return frm;
}

function run_validate(doc) {
  const frm = makeFrm(doc);
  handlers["Sales Invoice"].validate(frm);
  return frm;
}

// 1. A reference typed in by hand stays when there are no credit details.
let frm = run_validate({
  is_return: 1,
  custom_cn_ref: "SINV-2025-001",
  custom_credit_details: [],
});
assert(
  frm.doc.custom_cn_ref === "SINV-2025-001",
  "manual reference was wiped (got " + JSON.stringify(frm.doc.custom_cn_ref) + ")"
);
assert(
  frm.set_value_calls.length === 0,
  "unchanged reference should not be rewritten on every save"
);

// 2. Blank/undefined reference without credit details stays untouched.
frm = run_validate({ is_return: 1, custom_credit_details: [] });
assert(
  frm.doc.custom_cn_ref === undefined,
  "undefined reference must not be replaced by an empty string"
);
assert(frm.set_value_calls.length === 0, "nothing to save when there are no references");

frm = run_validate({ is_return: 1, custom_cn_ref: "", custom_credit_details: [] });
assert(frm.doc.custom_cn_ref === "", "empty reference must stay empty");
assert(frm.set_value_calls.length === 0, "empty reference must not be rewritten");

// 3. Manual references are kept and Credit Details invoices are appended.
frm = run_validate({
  is_return: 1,
  custom_cn_ref: "SINV-2025-009",
  custom_credit_details: [
    { sales_invoice: "SINV-2025-001" },
    { sales_invoice: "SINV-2025-002" },
  ],
});
assert(
  frm.doc.custom_cn_ref === "SINV-2025-009, SINV-2025-001, SINV-2025-002",
  "manual + credit details merge failed (got " +
    JSON.stringify(frm.doc.custom_cn_ref) +
    ")"
);

// 4. Credit Details only: references are still added automatically.
frm = run_validate({
  is_return: 1,
  custom_cn_ref: "",
  custom_credit_details: [
    { sales_invoice: "SINV-2025-001" },
    { sales_invoice: "SINV-2025-001" },
    { sales_invoice: "" },
  ],
});
assert(
  frm.doc.custom_cn_ref === "SINV-2025-001",
  "credit details were not mapped to references (got " +
    JSON.stringify(frm.doc.custom_cn_ref) +
    ")"
);

// 5. References already present are not duplicated.
frm = run_validate({
  is_return: 1,
  custom_cn_ref: "SINV-2025-001",
  custom_credit_details: [{ sales_invoice: "SINV-2025-001" }],
});
assert(
  frm.doc.custom_cn_ref === "SINV-2025-001",
  "duplicate reference added (got " + JSON.stringify(frm.doc.custom_cn_ref) + ")"
);
assert(frm.set_value_calls.length === 0, "duplicate reference should not be rewritten");

// 6. Commas, semicolons and new lines are normalised, order is preserved.
frm = run_validate({
  is_return: 1,
  custom_cn_ref: " SINV-2025-001 \nSINV-2025-002;SINV-2025-003,",
  custom_credit_details: [],
});
assert(
  frm.doc.custom_cn_ref === "SINV-2025-001, SINV-2025-002, SINV-2025-003",
  "reference list was not normalised (got " + JSON.stringify(frm.doc.custom_cn_ref) + ")"
);

// 7. Non-credit-note documents are never touched.
frm = run_validate({
  is_return: 0,
  custom_cn_ref: "KEEP-ME",
  custom_credit_details: [{ sales_invoice: "SINV-2025-001" }],
});
assert(
  frm.doc.custom_cn_ref === "KEEP-ME",
  "ordinary invoice reference was modified (got " + JSON.stringify(frm.doc.custom_cn_ref) + ")"
);
assert(frm.set_value_calls.length === 0, "ordinary invoices must not set the field");

// 8. The helper trims, splits and drops empty entries.
const refs = context.split_cn_references(" A , B\nC ;; , ");
assert(
  JSON.stringify(refs) === JSON.stringify(["A", "B", "C"]),
  "split_cn_references returned " + JSON.stringify(refs)
);
assert(
  JSON.stringify(context.split_cn_references(null)) === "[]",
  "split_cn_references must handle empty values"
);

// 9. Refresh must not hide the field with the multi-invoice toggle, otherwise
//    references entered by hand disappear from the form.
const refresh_frm = makeFrm({
  docstatus: 0,
  company: "Test Company",
  is_return: 1,
  custom_cn_ref: "SINV-2025-001",
  custom_credit_details: [],
});
handlers["Sales Invoice"].refresh(refresh_frm);
assert(
  !refresh_frm.toggles.some(([fieldname]) => fieldname === "custom_cn_ref"),
  "refresh toggled custom_cn_ref: " + JSON.stringify(refresh_frm.toggles)
);
assert(
  refresh_frm.toggles.some(
    ([fieldname, show]) => fieldname === "custom_credit_details" && !show
  ),
  "custom_credit_details should still follow the multi-invoice company flag"
);

console.log("All Credit Note References checks passed.");

