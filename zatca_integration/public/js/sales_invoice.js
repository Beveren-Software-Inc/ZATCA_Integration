frappe.ui.form.on('Sales Invoice', {
    onload: frm => {
        frm.trigger('set_custom_payment_method')
        frm.trigger('set_delivery_date')

        // negate the retention amount if is_return and custom_retention_amount is set
        if (frm.doc.is_return && frm.doc.custom_retention_account && frm.doc.custom_retention_amount && frm.is_new()) {
            frm.set_value('custom_retention_amount', (-1 * frm.doc.custom_retention_amount));
        }
    },
    refresh: frm => {
        if (frm.doc.docstatus === 1) {
            check_pdf_3a_enabled(frm, (enabled) => {
                frm.pdf3_enabled = enabled;
                if (!enabled){
                    console.log("mko hapa pia", enabled)
                return;
            }

            // Get PDF3A generation method and show button if method is selected
            get_pdf3a_generation_method(frm, function(generation_method) {
                if (generation_method) {
                    frm.add_custom_button(__('Print PDF+XML'), function () {
                        zatca_embed_qr_in_pdf(frm);
                    }, __('ZATCA Actions'));
                }
            });

            });
        }

        frm.trigger('set_custom_payment_method')
        frm.trigger('set_delivery_date')
        check_zatca_enabled(frm, (enabled) => {
            frm.zatca_enabled = enabled;
            if (!enabled){
                return;
            }
            frm.toggle_display("custom_zatca_submit_status", enabled);
            frm.toggle_display("custom_zatca_submit_time", enabled);
            frm.trigger('add_submit_button');
        });
        frm.trigger('add_restore_files_button');

        check_multi_sales_invoice_enabled(frm, (enabled) => {
        frm.zatca_enabled = enabled;
        frm.toggle_display("custom_credit_details", enabled);
        // "Credit Note References" is not toggled with the multi-invoice
        // feature: it stays available (per its own depends_on) on credit notes
        // where the original invoice is not linked, so it can be filled
        // manually as well.
        frm.toggle_display("custom_days_count", enabled);
        frm.toggle_display("custom_get_all_items", enabled);
        frm.toggle_display("custom_customer", enabled);
        frm.toggle_display("custom_shipping_address", enabled);
        frm.trigger('get_valid_sales_invoices');
    });

    check_sales_retention_enabled(frm, (enabled) =>{
        frm.zatca_enabled = enabled;
        frm.toggle_display("custom_retention_account", enabled)
        frm.toggle_display("custom_retention_percentage", enabled)
        frm.toggle_display("custom_retention_amount", enabled)
        frm.toggle_display("custom_base_retention_amount", enabled)
        frm.toggle_display("custom_retention_status", enabled)

    })
},

    validate: frm => {
        create_missing_cn_reference(frm);
    },


     shipping_address_name: function (frm) {
        frm.set_value('custom_shipping_address', frm.doc.shipping_address_name);
    },
    custom_shipping_address: function (frm) {
        frm.set_value('shipping_address_name', frm.doc.custom_shipping_address);
    },
    custom_get_all_items: frm => {
        frm.trigger('map_items_to_credit_details')
    },

    on_submit: frm => {
        // Reload to show Correct Status
        if (frm.doc.docstatus === 1 && frm.doc.custom_retention_amount) {
            frm.reload_doc();
        }
    },
    custom_retention_account: function(frm) {
        frm.set_df_property('custom_retention_amount', 'reqd', 1);
    },
    custom_retention_percentage: function(frm) {
        if (!frm.doc.custom_retention_account) {
            frappe.throw(__("Please select a Retention Account"));
        }
        if (frm.doc.custom_retention_account && frm.doc.custom_retention_percentage) {
            frm.trigger('set_retention_amount');
        }
    },
    custom_retention_amount: function(frm) {
        if (frm._updating_retention) {
            return;
        }
        if (!frm.doc.custom_retention_account) {
            frappe.throw(__("Please select a Retention Account"));
        }
        if (!frm.doc.net_total) {
            return;
        }
        let percentage = (frm.doc.custom_retention_amount / frm.doc.net_total) * 100;
        frm.set_value('custom_retention_percentage', percentage);
    },
    calculate: function(frm) {
        // Recalculate retention when items/taxes change net total (percentage-based retention).
        frm.trigger('sync_retention_amount');
    },
    sync_retention_amount: function(frm) {
        if (
            frm.doc.custom_retention_account &&
            frm.doc.custom_retention_percentage
        ) {
            frm.trigger('set_retention_amount');
        }
    },
    custom_generate_pdf3a_through: function(frm) {
        // Refresh the form to update button visibility when PDF3A method changes
        frm.refresh();
    },
    set_retention_amount: frm => {
        if (!frm.doc.custom_retention_account) {
            return;
        }

        let retention;
        if (frm.doc.custom_retention_percentage) {
            retention = (flt(frm.doc.net_total) * flt(frm.doc.custom_retention_percentage)) / 100;
        } else if (frm.doc.custom_retention_amount) {
            retention = frm.doc.custom_retention_amount;
        } else {
            return;
        }

        frm._updating_retention = true;
        frm.set_value('custom_retention_amount', retention);
        if (frm.doc.conversion_rate) {
            frm.set_value(
                'custom_base_retention_amount',
                flt(retention) * flt(frm.doc.conversion_rate)
            );
        }
        frm._updating_retention = false;
    },
    set_custom_payment_method: frm => {
        //check the frm is submitted or not
        if(frm.doc.docstatus == 1 || frm.doc.docstatus == 2){
            return;
        }
        if(frm.doc.customer){
            frappe.call({
                method: "zatca_integration.customization.sales_invoice.sales_invoice.update_payment_method",
                args: {
                    customer: frm.doc.customer,
                },
                callback: function(r) {
                    if (r.message) {
                        // Set the payment method to the invoice
                        frm.set_value('custom_payment_means', r.message);
                    } else if (frm.is_new()) {
                        // Not set on the customer: leave it blank so the user must choose one
                        frm.set_value('custom_payment_means', '');
                    }
                }
            });
        }
    },
    set_delivery_date: frm => {
        if(frm.doc.docstatus == 1 || frm.doc.docstatus == 2){
            return;
        }
        if(!frm.doc.custom_delivery_date){
            // check if items array has some items
            const items = frm.doc.items || [];
            const deliveryNotes = [...new Set(items.map(item => item.delivery_note).filter(Boolean))];

            console.log(deliveryNotes);

            if (deliveryNotes.length > 0) {
                // Fetch the delivery date from the of the notes
                frappe.call({
                    method: "zatca_integration.customization.sales_invoice.sales_invoice.update_delivery_date",
                    args: {
                    delivery_note: deliveryNotes[0]
                    },
                    callback: function(r) {
                        if (r.message) {
                            // Set the delivery date to the invoice
                            frm.set_value('custom_delivery_date', r.message);
                        }
                    }
                });
            }
        }
    },

    add_submit_button: frm => {
       if (frm.zatca_enabled === false) {
        return;
    }
        if (
            frm.doc.docstatus === 1 &&
            !frm.doc.custom_skip_zatca_submission &&
            frm.doc.custom_zatca_submit_status !== 'REPORTED' &&
            frm.doc.custom_zatca_submit_status !== 'CLEARED'
        ){

        frm.add_custom_button(__('Report'), () => {
                // Custom loader
                const loader = frappe.msgprint({
                    message: `<div class="flex items-center gap-4 text-blue-700">
                                <span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                                Resubmitting to ZATCA...
                              </div>`,
                    title: __('Please Wait'),
                    indicator: 'blue',
                    wide: true,
                    hide_on_page_change: true,
                });

                frappe.call({
                    method: 'zatca_integration.clearence_util.resend_einvoice',
                    args: {
                        doc: frm.doc
                    },
                    callback: function(response) {
                        frappe.msgprint(__('ZATCA Invoice Resubmission Successful'));
                        frm.reload_doc();
                    },
                    error: function(err) {
                        frappe.msgprint(__('ZATCA Resubmission Failed'));
                    },
                    always: function() {
                        loader.hide();
                    }
                });
            }, __('ZATCA Actions'));

        }

    },

    add_restore_files_button: frm => {
        if (
            frm.doc.docstatus !== 1 ||
            !['REPORTED', 'CLEARED'].includes(frm.doc.custom_zatca_submit_status) ||
            (frm.doc.custom_invoice_xml && frm.doc.custom_invoice_qr_code)
        ) {
            return;
        }

        frm.add_custom_button(__('Restore XML and QR'), () => {
            frappe.call({
                method: 'zatca_integration.clearence_util.restore_zatca_invoice_files',
                args: {
                    invoice: frm.doc.name
                },
                freeze: true,
                freeze_message: __('Restoring XML and QR from the ZATCA submission...'),
                callback: function() {
                    frappe.show_alert({
                        message: __('XML and QR restored'),
                        indicator: 'green'
                    });
                    frm.reload_doc();
                }
            });
        }, __('ZATCA Actions'));
    },

       map_items_to_credit_details: frm => {
        const existing_qtr_map = {};

        if (frm.doc.custom_credit_details) {
            frm.doc.custom_credit_details.forEach(row => {
                if (!existing_qtr_map[row.item]) {
                    existing_qtr_map[row.item] = 0;
                }
                existing_qtr_map[row.item] += row.qtr;
            });
        }

        frm.doc.items.forEach(item => {
            const total_existing_qtr = existing_qtr_map[item.item_code] || 0;
            const remaining_qty = item.qty - total_existing_qtr;
            console.log("Printing here",item.sales_invoice)
            if (Math.abs(remaining_qty) > 0) {
                let new_row = frm.add_child("custom_credit_details");
                new_row.sales_invoice = item.sales_invoice || '';
                new_row.item = item.item_code;
                new_row.qtr = remaining_qty;
            }
        });
        frm.refresh_field('custom_credit_details');
    },

    get_valid_sales_invoices: frm => {
        frm.fields_dict['custom_credit_details'].grid.get_field('sales_invoice').get_query = function (doc, cdt, cdn) {
        let row = locals[cdt][cdn];
        const today = frappe.datetime.get_today();
        const days = frm.doc.custom_days_count || 360; // Default to 360 days
        const start_date = frappe.datetime.add_days(today, -days);
        return {
            query: "zatca_integration.customization.sales_invoice.sales_invoice.get_valid_sales_invoices",
            filters: {
                customer: frm.doc.customer,
                shipping_address: frm.doc.custom_shipping_address || null,
                item_code: row.item,
                start_date: start_date
            }
        };
    };
    }

});

function check_sales_retention_enabled(frm, callback) {
    if (frm.doc.company) {
        frappe.call({
            method: "frappe.client.get_value",
            args: {
                doctype: "Company",
                filters: { name: frm.doc.company },
                fieldname: "custom_enable_sales_retention"
            },
            callback: function(r) {
                const enabled = !!r.message?.custom_enable_sales_retention ? 1 : 0;
                frm.zatca_sales_retention_enabled = enabled;

                frm.toggle_display("custom_enable_sales_retention", !!enabled);

                if (callback) callback(enabled);
            }
        });
    } else {
        if (callback) callback(0);
    }
}

function check_zatca_enabled(frm, callback) {
    if (frm.doc.company) {
        frappe.call({
            method: "frappe.client.get_value",
            args: {
                doctype: "Company",
                filters: { name: frm.doc.company },
                fieldname: "custom_enable_zatca_e_invoicing"
            },
            callback: function(r) {
                const enabled = !!r.message?.custom_enable_zatca_e_invoicing ? 1 : 0;
                frm.zatca_enabled = enabled;

                frm.toggle_display("custom_zatca_submit_status", !!enabled);
                frm.toggle_display("custom_zatca_submit_time", !!enabled);

                if (callback) callback(enabled);
            }
        });
    } else {
        if (callback) callback(0);
    }
}

function check_multi_sales_invoice_enabled(frm, callback) {
    if (frm.doc.company) {
        frappe.call({
            method: "frappe.client.get_value",
            args: {
                doctype: "Company",
                filters: { name: frm.doc.company },
                fieldname: [
                    "custom_enable_zatca_e_invoicing",
                    "custom_enable_multisales_invoice_on_credit_note"
                ]
            },
            callback: function(r) {
                const values = r.message || {};
                const zatca_enabled = !!values.custom_enable_zatca_e_invoicing;
                const multi_invoice_enabled = !!values.custom_enable_multisales_invoice_on_credit_note;
                const enabled = zatca_enabled && multi_invoice_enabled ? 1 : 0;

                frm.zatca_enabled = enabled;

                if (callback) callback(enabled);
            }
        });
    } else {
        if (callback) callback(0);
    }
}

function check_pdf_3a_enabled(frm, callback) {
    if (frm.doc.company) {
        frappe.call({
            method: "frappe.client.get_value",
            args: {
                doctype: "Company",
                filters: { name: frm.doc.company },
                fieldname: "custom_generate_pdf3a_through"
            },
            callback: function(r) {
                const enabled = !!r.message?.custom_generate_pdf3a_through;

                frm.zatca_enabled = enabled;

                frm.toggle_display("custom_generate_pdf3a_through", enabled);

                if (callback) callback(enabled);
            }
        });
    } else {
        if (callback) callback(0);
    }
}


// New feature from al-kneel
frappe.ui.form.on("Credit Details", {
    sales_invoice(frm, cdt, cdn) {
        fetch_sold_qty(frm, cdt, cdn);
        fetch_returned_qty(frm, cdt, cdn);
        fetch_available_qty(frm, cdt, cdn);
    },
    already_returned_qty(frm, cdt, cdn) {
        fetch_available_qty(frm, cdt, cdn);
    },
    item(frm, cdt, cdn) {
        let row = frappe.get_doc(cdt, cdn);

        if (frm.doc.custom_credit_details) {
            frappe.model.set_value(cdt, cdn, 'qtr', -Math.abs(row.qtr));
        }
    },
    qtr(frm, cdt, cdn) {
        let row = frappe.get_doc(cdt, cdn);

        if (frm.doc.custom_credit_details) {
            frappe.model.set_value(cdt, cdn, 'qtr', -Math.abs(row.qtr));
        }
    }
});

// HELPER FUNCTIONS To FETCH QUANTITIES IN CREDIT DETAILS TABLE
function fetch_sold_qty(frm, cdt, cdn) {
    let row = frappe.get_doc(cdt, cdn);
    if (row.item) {
        frappe.call({
            method: "zatca_integration.customization.sales_invoice.sales_invoice.get_batch",
            args: {
                customer: frm.doc.customer,
                sales_invoice: row.sales_invoice,
                item: row.item
            },
            callback: function (r) {
                if (r.message) {
                    r.message.forEach(item => {
                        frappe.model.set_value(cdt, cdn, "sold_qty", item.qty);
                        frappe.model.set_value(cdt, cdn, "available_qty_to_return", item.qty-row.total_returned_qty);
                    });
                    frm.refresh_field('custom_credit_details');
                }
            }
        });
    }
}

function fetch_returned_qty(frm, cdt, cdn) {
    let row = frappe.get_doc(cdt, cdn);
    if (row.item && row.sales_invoice) {
        frappe.call({
            method: "zatca_integration.customization.sales_invoice.sales_invoice.returned_qty",
            args: {
                customer: frm.doc.customer,
                sales_invoice: row.sales_invoice,
                item: row.item
            },
            callback: function (r) {
                if (r.message) {
                    frappe.model.set_value(cdt, cdn, "already_returned_qty", r.message.total_returned_qty);
                }
            }
        });
    }
}
function fetch_available_qty(frm, cdt, cdn) {
    let row = frappe.get_doc(cdt, cdn);
    if (row.item && row.sales_invoice) {
        frappe.call({
            method: "zatca_integration.customization.sales_invoice.sales_invoice.returned_qty",
            args: {
                customer: frm.doc.customer,
                sales_invoice: row.sales_invoice,
                item: row.item
            },
            callback: function (r) {
                if (r.message) {
                    let total_qtr = 0;
                    (frm.doc.custom_credit_details || []).forEach(function (child_row) {
                        if (
                            child_row.sales_invoice === row.sales_invoice &&
                            child_row.item === row.item &&
                            child_row.name !== row.name
                        ) {
                            total_qtr += child_row.qtr || 0;
                        }
                    });
                    frappe.model.set_value(cdt, cdn, "available_qty_to_return", row.sold_qty + r.message.total_returned_qty + total_qtr);
                }
            }
        });
    }
}

function create_missing_cn_reference(frm) {
    if (frm.doc.is_return !== 1) {
        return;
    }

    // Keep the references that were entered manually and only append the
    // invoice names coming from the Credit Details table. Overwriting the
    // field here used to wipe manual entries on every save.
    const references = split_cn_references(frm.doc.custom_cn_ref);

    (frm.doc.custom_credit_details || []).forEach(row => {
        if (row.sales_invoice && !references.includes(row.sales_invoice)) {
            references.push(row.sales_invoice);
        }
    });

    const value = references.join(', ');
    if (value !== (frm.doc.custom_cn_ref || '')) {
        frm.set_value('custom_cn_ref', value);
    }
}

// References may be separated by commas, semicolons or new lines.
function split_cn_references(value) {
    return (value || '')
        .split(/[,\n;]+/)
        .map(reference => reference.trim())
        .filter(reference => reference);
}

function get_pdf3a_generation_method(frm, callback) {
    if (frm.doc.company) {
        frappe.call({
            method: "frappe.client.get_value",
            args: {
                doctype: "Company",
                filters: { name: frm.doc.company },
                fieldname: "custom_generate_pdf3a_through"
            },
            callback: function(r) {
                const generation_method = r.message?.custom_generate_pdf3a_through || "";
                if (callback) callback(generation_method);
            }
        });
    } else {
        if (callback) callback("");
    }
}

function zatca_embed_qr_in_pdf(frm) {
    if (frm.doc.docstatus !== 1) {
        return;
    }

    // Get the PDF3A generation method from company
    get_pdf3a_generation_method(frm, function(generation_method) {
        if (!generation_method) {
            return;
        }

    if (generation_method === "Image Generation") {
        frappe.call({
            method: "zatca_integration.customization.sales_invoice.generate_pdf_image.zatca_embed_qr_in_pdf",
            args: {
                invoice_name: frm.doc.name,
            },
            callback: function(r) {
                if (r.message) {
                    window.open(r.message.file_url, "_blank");
                } else {
                    frappe.msgprint(__("Failed to generate PDF-A3"));
                }
            }
        });
        return;
    }

    if (generation_method === "Convertapi") {
        frappe.call({
            method: "frappe.client.get_list",
            args: {
                doctype: "Print Format",
                fields: ["name"],
                filters: {
                    doc_type: "Sales Invoice",
                    "disabled": 0,
                }
            },
            callback: function(res) {
                let print_formats = res.message.map(pf => pf.name);

                let default_format = frm.meta.default_print_format || frappe.boot.sysdefaults.print_format;

                if (!print_formats.includes(default_format)) {
                    print_formats.unshift(default_format);
                }
                    console.log("Mania")
                // Create dialog
                let d = new frappe.ui.Dialog({
                    title: __("Select Print Format"),
                    fields: [
                        {
                            label: "Print Format",
                            fieldname: "print_format",
                            fieldtype: "Select",
                            options: print_formats.join("\n"),
                            default: default_format,
                        },

                    ],
                    primary_action_label: __("Generate PDF"),
                    primary_action(values) {
                        d.hide();

                        frappe.call({
                            method: "zatca_integration.customization.sales_invoice.generate_pdf_3a_convertapi.generate_pdf3a_with_xml",
                            args: {
                                invoice_name: frm.doc.name,
                                print_format: values.print_format,

                            },
                            callback: function(r) {
                                if (r.message) {
                                    window.open(r.message.file_url, "_blank");
                                } else {
                                    frappe.msgprint(__("Failed to generate PDF-A3"));
                                }
                            }
                        });
                    }
                });

                d.show();
            }
        });
    }
    });
}
