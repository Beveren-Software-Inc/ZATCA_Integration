frappe.ui.form.on("Company", {
	refresh(frm) {
		add_credit_note_reference_button(frm);
	},
	custom_zatca_setup(frm) {
		run_zatca_vat_setup(frm);
	},
});

async function run_zatca_vat_setup(frm) {
	if (frm.is_new()) {
		frappe.msgprint({
			title: __("Save Required"),
			message: __("Please save the company before running ZATCA setup."),
			indicator: "orange",
		});
		return;
	}

	if (frm.doc.country !== "Saudi Arabia") {
		frappe.msgprint({
			title: __("Not Applicable"),
			message: __("ZATCA VAT setup is only available for companies in Saudi Arabia."),
			indicator: "orange",
		});
		return;
	}

	const already_done = cint(frm.doc.custom_zatca_vat_setup_done);
	if (already_done) {
		frappe.confirm(
			__(
				"ZATCA VAT setup was already completed for this company. Run again to create any missing items?"
			),
			() => start_zatca_vat_setup(frm, 1),
			() => {}
		);
		return;
	}

	start_zatca_vat_setup(frm, 0);
}

async function start_zatca_vat_setup(frm, force) {
	let steps;
	try {
		steps = await frappe.xcall(
			"zatca_integration.saudi_arabia_electronic_invoicing.vat_setup.get_ksa_vat_setup_steps"
		);
	} catch (e) {
		return;
	}

	const dialog = build_progress_dialog(steps);
	dialog.show();

	frm.dashboard.set_headline_alert(
		`<div class="form-message blue"><strong>${__("ZATCA Setup")}</strong>: ${__(
			"Running…"
		)}</div>`
	);

	for (let i = 0; i < steps.length; i++) {
		const step = steps[i];
		set_step_state(dialog, step.name, "running");
		frappe.show_progress(__("ZATCA Setup"), i + 1, steps.length, __(step.label));

		try {
			const result = await frappe.xcall(
				"zatca_integration.saudi_arabia_electronic_invoicing.vat_setup.run_ksa_vat_setup_step",
				{
					company: frm.doc.name,
					step: step.name,
					force: force,
				}
			);

			if (result && result.skipped && result.reason === "already_done") {
				set_step_state(dialog, step.name, "skipped", result.message);
				finish_setup_dialog(dialog, frm, "blue", result.message || __("Setup already completed."));
				return;
			}

			set_step_state(dialog, step.name, "done", result && result.message);
		} catch (e) {
			set_step_state(dialog, step.name, "failed", e.message || __("Failed"));
			finish_setup_dialog(dialog, frm, "red", __("ZATCA setup failed. Check the Error Log."));
			return;
		}
	}

	finish_setup_dialog(
		dialog,
		frm,
		"green",
		__("KSA VAT accounts, tax templates, categories, and tax rules are configured.")
	);
	frm.reload_doc();
}

function finish_setup_dialog(dialog, frm, indicator, message) {
	frappe.hide_progress();
	dialog._can_close = true;
	dialog.set_secondary_action_label(__("Close"));
	dialog.$wrapper.find(".modal-header .btn-modal-close").show();

	const headline_color = indicator === "green" ? "green" : indicator === "red" ? "red" : "blue";
	const headline_label =
		indicator === "green" ? __("Completed") : indicator === "red" ? __("Failed") : __("Skipped");
	frm.dashboard.set_headline_alert(
		`<div class="form-message ${headline_color}"><strong>${__("ZATCA Setup")}</strong>: ${headline_label}</div>`
	);
	frappe.show_alert({ message: message, indicator: indicator });
}

function build_progress_dialog(steps) {
	const rows = steps
		.map(
			(step) => `
			<div class="zatca-setup-step" data-step="${frappe.utils.escape_html(step.name)}"
				style="display:flex;align-items:flex-start;gap:10px;padding:8px 0;border-bottom:1px solid var(--border-color);">
				<span class="zatca-setup-indicator" style="min-width:18px;margin-top:2px;font-weight:600;">○</span>
				<div style="flex:1;">
					<div class="zatca-setup-label" style="font-weight:500;">${frappe.utils.escape_html(__(step.label))}</div>
					<div class="zatca-setup-detail text-muted small" style="margin-top:2px;"></div>
				</div>
			</div>`
		)
		.join("");

	const dialog = new frappe.ui.Dialog({
		title: __("ZATCA VAT Setup"),
		size: "large",
		static: true,
		fields: [
			{
				fieldtype: "HTML",
				fieldname: "progress",
				options: `<div class="zatca-setup-progress">${rows}</div>`,
			},
		],
		secondary_action_label: __("Please wait…"),
		secondary_action() {
			if (dialog._can_close) {
				dialog.hide();
			}
		},
	});

	dialog._can_close = false;
	dialog.$wrapper.find(".modal-header .btn-modal-close").hide();
	return dialog;
}

function set_step_state(dialog, step_name, state, detail) {
	const $row = dialog.$wrapper.find(`.zatca-setup-step[data-step="${step_name}"]`);
	if (!$row.length) {
		return;
	}

	const $indicator = $row.find(".zatca-setup-indicator");
	const $detail = $row.find(".zatca-setup-detail");

	const styles = {
		pending: { text: "○", color: "var(--text-muted)" },
		running: { text: "●", color: "var(--blue-500)" },
		done: { text: "✓", color: "var(--green-500)" },
		skipped: { text: "–", color: "var(--text-muted)" },
		failed: { text: "✕", color: "var(--red-500)" },
	};
	const style = styles[state] || styles.pending;

	$indicator.text(style.text).css("color", style.color);
	if (detail) {
		$detail.text(detail);
	} else if (state === "running") {
		$detail.text(__("Creating…"));
	} else if (state === "done") {
		$detail.text(__("Done"));
	}
}

/* ---------------------------------------------------------------------------
 * Credit Note References from the ZATCA matched invoice Excel report
 * ------------------------------------------------------------------------- */

function add_credit_note_reference_button(frm) {
	if (frm.is_new()) {
		return;
	}

	frm.add_custom_button(__("Update Credit Note References"), () => {
		show_credit_note_reference_dialog(frm);
	});
}

function show_credit_note_reference_dialog(frm) {
	const dialog = new frappe.ui.Dialog({
		title: __("Update Credit Note References from Excel"),
		size: "large",
		fields: [
			{
				fieldtype: "HTML",
				fieldname: "instructions",
				options: `<p class="text-muted small">${__(
					"Upload the ZATCA matching Excel file. Every draft credit note of {0} listed in the {1} column will get the value of its {2} column saved in Credit Note References. A credit note listed on several rows collects all of its matched invoice numbers.",
					[
						`<b>${frappe.utils.escape_html(frm.doc.name)}</b>`,
						`<b>${__("ERP NEXTInvoice No")}</b>`,
						`<b>${__("Matched Invoice No")}</b>`,
					]
				)}</p>`,
			},
			{
				fieldtype: "Attach",
				fieldname: "excel_file",
				label: __("Excel File (.xlsx)"),
				reqd: 1,
			},
			{
				fieldtype: "Check",
				fieldname: "overwrite_existing",
				label: __("Overwrite existing Credit Note References"),
				default: 1,
				description: __(
					"When unchecked, credit notes that already have references are left untouched."
				),
			},
		],
		primary_action_label: __("Update Credit Notes"),
		primary_action(values) {
			if (!values.excel_file) {
				frappe.msgprint(__("Please upload the Excel file with the matched invoices."));
				return;
			}

			dialog.hide();
			update_credit_note_references(frm, values);
		},
	});

	dialog.show();
	return dialog;
}

async function update_credit_note_references(frm, values) {
	frappe.dom.freeze(__("Updating credit note references…"));

	try {
		const result = await frappe.xcall(
			"zatca_integration.customization.company.update_credit_note_references_from_excel",
			{
				company: frm.doc.name,
				file_url: values.excel_file,
				overwrite_existing: cint(values.overwrite_existing),
			}
		);
		show_credit_note_reference_result(result);
	} catch (e) {
		// frappe.xcall already displays the server error
	} finally {
		frappe.dom.unfreeze();
	}
}

function show_credit_note_reference_result(result) {
	const updated = result.updated || [];
	const unchanged = result.unchanged || [];
	const skipped = result.skipped || [];

	const summary = [
		[__("Credit notes in file"), result.credit_notes_in_file || 0],
		[__("Credit notes updated"), updated.length],
		[__("Already up to date"), unchanged.length],
		[__("Skipped"), skipped.length],
	]
		.map(([label, value]) => `<tr><td>${label}</td><td class="text-right"><b>${value}</b></td></tr>`)
		.join("");

	let message = `<table class="table table-bordered" style="margin-bottom:12px;">${summary}</table>`;

	if (updated.length) {
		message +=
			`<h5>${__("Updated Credit Notes")}</h5>` +
			build_result_table(
				[__("Credit Note"), __("Credit Note References")],
				updated.map((row) => [row.name, row.custom_cn_ref])
			);
	}

	if (skipped.length) {
		message +=
			`<h5 style="margin-top:16px;">${__("Skipped")}</h5>` +
			build_result_table(
				[__("Credit Note"), __("Reason")],
				skipped.map((row) => [row.name, row.reason])
			);
	}

	frappe.msgprint({
		title: __("Credit Note References Update"),
		message: message,
		wide: true,
		indicator: updated.length ? "green" : "orange",
	});
}

function build_result_table(headers, rows) {
	const head = headers.map((header) => `<th>${header}</th>`).join("");
	const body = rows
		.map(
			(row) =>
				`<tr>${row
					.map((cell) => `<td>${frappe.utils.escape_html(cstr(cell || ""))}</td>`)
					.join("")}</tr>`
		)
		.join("");

	return `<div style="max-height:260px;overflow-y:auto;">
		<table class="table table-bordered table-sm">
			<thead><tr>${head}</tr></thead>
			<tbody>${body}</tbody>
		</table>
	</div>`;
}

