# 🇸🇦 ZATCA Integration for ERPNext

[![CI](https://github.com/Beveren-Software-Inc/zatca_integration/actions/workflows/ci.yml/badge.svg)](https://github.com/Beveren-Software-Inc/zatca_integration/actions/workflows/ci.yml)

## Overview

This app delivers clean, powerful features that are simple to install and configure for Saudi Arabia's ZATCA e-invoicing compliance. Streamline your B2B clearance and B2C reporting workflows with automated XML generation, digital signing, and real-time ZATCA integration.

**Perfect for SMBs and enterprises** looking for reliable, easy-to-use ZATCA compliance without the complexity. No SDK downloads or complex setup required - just install, configure, and go live with foolproof ZATCA integration trusted by many enterprises and SMBs across the Kingdom.

## Key Features

### **📋 Invoice Management**
- **B2B Standard Invoices** - Complete clearance workflow for Business Customers (B2B)
- **B2C Simplified Invoices** - Reporting workflow for Individual Customers (B2C)
- **Credit Notes** - Credit note processing with ZATCA compliance (B2B and B2C)
- **Multi-Currency Support** - SAR and USD invoicing with currency conversion
- **Invoice Retention** - Retention management with ZATCA compliance (Fixed Amount OR Percentage)

### **🏢 Multi-Entity Support**
- **Multi-Company Operations** - Support for multiple entities with different VAT/CR numbers
- **Multi-Branch Configuration** - Branch-specific settings and operations with same or different CR
- **Data Validation** - Comprehensive validation before ZATCA submission for error-proof processing
- **Environment Management** - Fatoora Simulation and production environment support - test in simulation first and then enable production


### **⚡ Technical Features**
- **Real-time and Batch Processing** - Invoice clearance and reporting workflows in real-time, share your invoices with customers instantly
- **XML & QR Generation** - Automatic generation of compliant XML and QR codes with built-in print formats and email capabilities
- **Testing Environments** - Support for both ZATCA Simulation and Production portals
- **Audit Trail** - Complete tracking of all ZATCA requests and responses with detailes Tab in Sales invlice

### **📊 Tax Compliance**
- **Standard Rate (15%)** - VAT compliance for standard transactions
- **Zero Rate** - Export and qualifying zero-rated supplies
- **Exempt Rate** - Tax-exempt transactions with proper documentation
- **Customer Scenarios** - Local customers, international customers, VAT/non-VAT combinations

### **📈 Reporting**
- **VAT Reports** - VAT collected and payable reports
- **Sales Reports** - Sales reporting for tax filing purposes
- **Transaction Logs** - Detailed transaction history and status tracking
- **Built-in Print Formats** - Professional invoice templates ready for use

### **🌐 Cloud & Environment Support**
- **Frappe Cloud Optimized** - Fully compatible with Frappe Cloud hosting
- **Multiple ZATCA Environments** - Support for sandbox, simulation, and production
- **Environment Switching** - Easy migration from testing to live environments
- **Cloud-Native Architecture** - Built for scalability and performance

## 🔧 Quick Installation

### Prerequisites
- ERPNext v14+ or v15+
- Python 3.10+
- Valid ZATCA CSR and certificates

### Installation Steps

1. **Install the App**
   ```bash
   # Get the app
   bench get-app https://github.com/beverensoftware/zatca_integration.git

   # Install on your site
   bench --site [site-name] install-app zatca_integration
   ```

2. **Setup ZATCA Configuration**
   ```bash
   # Run setup wizard
   bench --site [site-name] migrate
   ```

3. **Configure Your Company**
   - Navigate to Company Settings
   - Enable ZATCA E-Invoicing
   - Upload your ZATCA certificates
   - Configure tax templates

### 🏗️ Development Setup

1. **Create Development Site**
   ```bash
   bench new-site zatca.local
   bench --site zatca.local install-app erpnext
   bench --site zatca.local install-app zatca_integration
   bench --site zatca.local add-to-hosts
   ```

2. **Development Commands**
   ```bash
   # Start development server
   bench start

   # Run migrations
   bench --site zatca.local migrate

   # Clear cache
   bench --site zatca.local clear-cache
   ```

## ⚙️ Configuration Guide

### 1. **Generate Production CSID**

#### Step 1.1: Provide Company Information (Generate CSR)
Enter your company registration details, tax information, and VAT number, then generate CSR.

![Company Information](docs/screenshots/Generate_CSR.png)

#### Step 1.2: Create Compliance CSID
From CSR, create Compliance CSID using OTP and validate CSID.

![Compliance CSID Creation](docs/screenshots/Generate_CSID.png)

#### Step 1.3: Generate Production CSID
Generate Production CSID from validated Compliance CSID.

![Production CSID Generation](docs/screenshots/Generate_PSID.png)

### 1.4: **Renew Production CSID**

When your Production CSID is about to expire or has expired, follow these steps to renew it:

#### Step-by-Step Renewal Process:

1. **Create a New ZATCA CSR**
   - Go to ZATCA CSR Settings
   - Duplicate the original CSR you are currently using
   - Generate new configuration for the duplicated CSR

2. **Create Compliance CSID from New CSR**
   - Create a new Compliance CSID using the CSR you just created
   - Follow the same process as Step 1.2 above

3. **Enable Renewal Mode**
   - In the Compliance CSID document, tick the checkbox **"Renew Production CSID"**
   - A field will appear to select the Production CSID you want to renew
   - Pick the Production CSID from the displayed field

4. **Get Renewal OTP from Fatoora Portal**
   - Go to the Fatoora portal
   - Navigate to the **"Renewal CSID"** page
   - Generate a new OTP for renewal
   - **Important:** OTPs expire quickly (usually within 5-10 minutes), so generate it right before you need it

5. **Enter OTP and Renew**
   - Enter the OTP you just generated in the OTP field of the Compliance CSID document
   - **Save** the document
   - Click the **"Renew Production CSID"** button

#### What Happens After Renewal:

**Scenario 1: Direct Renewal (Success)**
If the renewal is successful, you will see a success message indicating that your Production CSID has been renewed and updated automatically. **No further action is required** - you can continue using your Production CSID for invoice clearance and reporting immediately.

**Scenario 2: Renewal with Compliance Check Required**
Sometimes, when you click "Renew Production CSID", you may see a status message showing **"NOT_COMPLIANT"**. This means:

1. **Your Compliance CSID has been renewed successfully** - The system has updated your Compliance CSID with new credentials.

2. **You need to complete compliance checks** - Before you can use the renewed credentials, ZATCA requires you to validate your invoices through compliance testing.

3. **Generate a new Production CSID** - After completing the compliance checks, you need to generate a new Production CSID from the renewed Compliance CSID (similar to Step 1.3 above).

4. **Use the new Production CSID** - Once the new Production CSID is generated, update your Company Settings to use this new Production CSID for all future invoice submissions.

**Important Notes:**
- Make sure you have a **fresh OTP** from the Fatoora portal before starting the renewal process. OTPs expire quickly (usually within 5-10 minutes), so generate it right before you need it.
- Ensure the OTP is generated from the **same environment** (Simulation or Production) that matches your ZATCA Environment setting.
- The VAT number used to generate the OTP must match the VAT number in your CSR Settings.
- If you see "Invalid-OTP" error, generate a new OTP from the Fatoora portal and try again immediately.

### 2. **Company Configuration**

  i. *Enable ZATCA E-Invoicing*
Activates ZATCA Phase 2 integration for the company.
Once enabled, all invoices will be validated according to ZATCA’s e-invoicing rules.

ii. *ZATCA Phase*
Select which ZATCA Phase applies to your company. For ongoing compliance, choose **ZATCA Phase 2**.

iii. *Production CSID (Phase 2 Only)*
<br/>Enter the **Production CSID** that contains your ZATCA certificate.
In sandbox/testing mode, this field may display **Sandbox**.
In production, you must configure the official Production CSID to ensure invoices are legally valid.

iv. *Enforce Date Validation*
<br/>Ensures that invoice dates strictly follow ZATCA’s requirements. Recommended to keep this **enabled** to avoid ZATCA fines caused by incorrect or backdated entries.

v. *Enable Multi-Sales Invoice on Credit Note*
Not directly tied to ZATCA compliance.
Useful if you want to issue a **single credit note** that applies to multiple sales invoices.
Example: If a customer returns goods from different invoices, you can generate one consolidated credit note.

vi. *Enable Sales Retention*
Designed for project-based billing.
Example: You bill 75% now and retain 25% until project completion.
With this option enabled, ERPNext allows entry of **retention amounts** in sales invoices.
**Note for ZATCA:** The retention is still included in the invoice total sent to ZATCA, assuming the full project value is invoiced.

vii *B2C Auto Sales Submission + Submission Frequency*
-   **B2C Auto Sales Submission Enabled:** Switches from real-time submission to batch submission for high-volume retail invoices.

-   **Sales Information Submission Frequency:** Appears only when auto submission is enabled; sets how often invoices are submitted in bulk (e.g., every 2 hours, daily).

![Company Configuration](docs/screenshots/Company_Settings.png)

#### Updating Credit Note References from the matching Excel report

Open a saved **Company** and click **Update Credit Note References** in the form
toolbar. Upload the ZATCA matching report (`.xlsx`) and every **draft** credit
note of that company listed in the file gets its **Credit Note References**
(`custom_cn_ref`) set from the **Matched Invoice No** column.

- The header may sit below a title row (`ERP NEXTInvoice No` /
  `Matched Invoice No`); rows above it are ignored.
- Every row of the file is processed in one request, so the list view's page
  size (20/200…) does not limit which credit notes get updated.
- A credit note that appears on several rows (several returned items) collects
  all of its matched invoice numbers, de-duplicated, in file order.
- Existing values are overwritten by default; untick *Overwrite existing Credit
  Note References* to leave already-filled credit notes untouched.
- Invoices that are missing, submitted, not credit notes, or belong to another
  company are skipped and listed in the summary dialog.

### 3. **Sales and Purchase Taxes and Charges Template**
1. Configure Tax Type: Standard vs Zero or Exempt
2. For Zero and Exempt rates, choose the appropriate reason if you use these tax types
3. This is important for correct VAT report calculation and reporting

### 4. **Purchase Taxes and Charges Template**
1. Configure Tax Type: Standard vs Zero or Exempt
2. For Zero and Exempt rates, choose appropriate reason if you use these tax types
![Tax Templates Configuration](docs/screenshots/Salestax_Template.png)

### 4. **Customer Setup**
- Customer Name and Arabic name are mandatory
- Customer Country is mandatory (defaults to Saudi Arabia)
- Customer VAT information setup in ZATCA tab
- Customer must have a valid primary address

![Customer Setup](docs/screenshots/Customer_Settings.png)

### 5. **Invoice Processing**
- Now start submitting your invoices and they will be automatically reported to ZATCA
- Seamless and real-time integration with ZATCA systems

![Invoice Processing](docs/screenshots/Sales_Invoices.png)

### 6. **VAT Reports and Audit Logs**
- VAT reports will be ready for you to file your taxes in any period - monthly or quarterly
- All transactions are recorded in the system including error codes that can be navigated from the workspace quickly and easily

![VAT Reports](docs/screenshots/ZATCA_Workspace.png)

## 🛠️ Support & Documentation

### Getting Help
- **Support Email**: support@beverensoftware.com
- **Issues**: Report bugs via GitHub issues

### Requirements
- Valid ZATCA registration and certificates
- ERPNext system administrator access
- Basic understanding of Saudi tax regulations

### Running the Tests
The Saudi national-address fields in the Address / Customer / Supplier quick entry
dialogs are covered by two dependency-free suites (no browser or site needed). Run
them from the bench directory:

```bash
# JavaScript: quick-entry wrapping, field labels, required state, frappe.meta isolation
node apps/zatca_integration/zatca_integration/test/js/test_quick_entry_address.js

# JavaScript: Credit Note References (manual entries kept, Credit Details merged)
node apps/zatca_integration/zatca_integration/test/js/test_credit_note_references.js

# Python: Customer / Supplier -> Address hand-over helpers
PYTHONPATH=apps/zatca_integration:apps/frappe env/bin/python -m unittest \
  zatca_integration.test.test_quick_entry_address

# Python: Company > "Update Credit Note References" Excel parser
PYTHONPATH=apps/zatca_integration:apps/frappe env/bin/python -m unittest \
  zatca_integration.test.test_credit_note_excel
```

The Python suite also runs on a site with
`bench --site <site> run-tests --module zatca_integration.test.test_quick_entry_address`.

## 🏢 About Beveren Software

Beveren Software provides ERP solutions and digital transformation services in the Middle East, specializing in:

- ERPNext Implementation & Customization
- ZATCA Compliance Solutions
- Digital Transformation Consulting
- Cloud Migration Services
- Enterprise Integration Solutions

### Contact Information
- **Website**: [beverensoftware.com](https://beverensoftware.com)
- **Email**: info@beverensoftware.com
- **Support**: support@beverensoftware.com
- **LinkedIn**: [Beveren Software](https://linkedin.com/company/beveren-software)

---

*Developed by Beveren Software for the Saudi business community*
