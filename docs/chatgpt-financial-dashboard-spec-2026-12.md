# Financial Operating System Dashboard — archived requirements

Source: December 2026 ChatGPT Codex handoff. This is a historical product specification, not current financial or tax advice. Actual account balances, bureau scores, income history and other sensitive seed data are intentionally omitted. Verify current rules, entity status, and assumptions before implementation. The existing dashboard remains authoritative for application behavior.

# 1. Objective

Build a local-first financial operating system that consolidates Jonathan Sherman's personal and business finances into one dashboard while preserving strict separation between legal entities.

The system should support:

- Year-end bookkeeping and reconciliation
- Personal cash-flow management
- Business P&L reporting
- Balance-sheet and net-worth tracking
- Credit/debt management
- Tax categorization
- Entity-level tax treatment
- Expense substantiation
- Income volatility analysis
- Historical year-over-year comparison
- 2027 budgeting and forecasting
- CPA/accountant-ready exports
- Audit-defense documentation
- Financial decision support

The dashboard should answer four primary questions:

1. **Where did the money come from?**
2. **Where did the money go?**
3. **What is the current financial position?**
4. **What decisions should be made for 2027?**

The application is not itself a tax preparer or legal adviser. Tax classifications should be considered proposed classifications until reviewed or incorporated into an actual return.

---

# 2. Product Philosophy

The system should operate like a lightweight personal/business CFO platform rather than a consumer budgeting application.

The hierarchy should be:

**Transaction → Account → Entity → Category → Tax Treatment → Reporting Period → Consolidated Financial Position**

Every transaction should ultimately be traceable to:

- Original source
- Original description
- Normalized merchant/vendor
- Account
- Entity
- Amount
- Date
- Transaction type
- Budget category
- Accounting category
- Tax category
- Deductibility
- Business justification
- Supporting evidence
- Review status

Never destroy original transaction data during normalization.

---

# 3. Critical Entity Separation

The consolidated dashboard may show combined finances, but the underlying books must remain segregated.

Create an `entities` table with fields including:

- entity_id
- legal_name
- display_name
- entity_type
- tax_treatment
- EIN if supplied
- state
- formation_date
- active/inactive
- tax_form
- fiscal_year
- business_purpose
- notes

Known entities should be represented separately.

### Personal
Jonathan Sherman

### Return Records
Known prior structure includes:

- Return Records Retail & Entertainment LLC
- d/b/a Return Records / Return Records LLC
- Music label, DJ, event, creative and entertainment operations
- Prior tax treatment: single-member LLC / Schedule C

### Publishing
Separate publishing entity has historically existed and should not automatically be merged with the label.

### J. Sherman & Company
A new company formation was initiated in November 2026 in connection with anticipated C2C consulting work.

Formation and election costs should be reconciled from original records.

The dashboard must require confirmation of the **exact legal name and final tax status from formation documents** rather than assuming the colloquial name used in conversation is legally correct.

If no C2C revenue ultimately occurs, the dashboard should still track:

- Formation costs
- State fees
- Registered-agent expenses
- Tax election expenses
- Banking expenses
- Compliance obligations
- Entity status

---

# 4. Core Dashboard Navigation

Create the following primary dashboard modules.

## A. Executive Overview

The first page should provide a CFO-style financial snapshot.

### KPI Tiles

Include:

- YTD Gross Income
- YTD Net Income
- Average Monthly Income
- Current Monthly Income
- Income Growth YoY
- Income Volatility
- Total Expenses
- Average Monthly Expenses
- Current Monthly Burn
- Net Cash Flow
- Savings Rate
- Total Cash
- Emergency Fund
- Total Investments
- Total 401(k)
- Total Assets
- Total Liabilities
- Net Worth
- Revolving Credit Debt
- Student Loan Debt
- Credit Utilization
- Average Credit Score
- Current Credit Score
- Credit Score Change YTD
- Credit Score Volatility
- Debt Reduction YTD
- Tax-Deductible Business Expenses
- Estimated Tax Liability
- Estimated Tax Payments / Withholding
- Estimated Refund or Amount Due
- Business Revenue
- Business Expenses
- Business Net Income
- Months of Runway
- Debt-Service Ratio

Tiles should support:

- Current value
- Prior-month value
- Prior-year value
- Absolute change
- Percentage change
- Trend arrow

---

# 5. Cash Flow Dashboard

Track cash movement over time.

Charts:

### Income vs. Expenses
Monthly line/bar chart showing:

- Gross income
- Net income
- Expenses
- Net cash flow

Allow filtering by:

- Month
- Quarter
- Year
- Entity
- Account
- Income source

### Monthly Burn

Calculate:

`Total Monthly Expenses / Month`

Display:

- Current month
- 3-month average
- 6-month average
- 12-month average

### Savings Rate

Calculate:

`(Net Income - Expenses) / Net Income`

Also provide:

- Gross savings rate
- Net savings rate
- Retirement-adjusted savings rate

---

# 6. Income Dashboard

Create a normalized income ledger.

## Income Schema

Fields:

- income_id
- date
- day
- month
- quarter
- year
- payer
- normalized_payer
- entity
- income_type
- gross_amount
- federal_tax_withheld
- NY_tax_withheld
- NYC_tax_withheld
- Social_Security
- Medicare
- retirement_contribution
- benefits_deduction
- other_deductions
- net_amount
- account_received
- payment_frequency
- recurring / nonrecurring
- source_document
- notes

### Income Categories

Examples:

- W-2 Salary
- Contract Income
- DJ Income
- Consulting Income
- Streaming Revenue
- Distribution Revenue
- Publishing Revenue
- Performance Royalties
- Mechanical Royalties
- Event Revenue
- Sponsorship
- Reimbursements
- Unemployment
- Investment Income
- Interest
- Dividends
- Other

---

# 8. Income Volatility

Create an `income_volatility` metric.

Measure:

- Month-over-month income variance
- Standard deviation of monthly income
- Number of months with zero employment income
- Number of employers/payers per year
- Percentage of income attributable to largest payer
- Recurring vs. non-recurring income
- Time between income sources

Create a KPI:

### Income Stability Score

Suggested inputs:

- Number of income sources
- Variability
- Employment gaps
- Recurring income percentage
- Business income percentage
- Cash runway

Also track:

### Days Without Primary Income

This is especially relevant to 2026 and should help quantify financial instability caused by employment transitions.

---

# 9. Transaction Master Ledger

Every source must map into one canonical transaction table.

## Required Fields

- transaction_id
- source_transaction_id
- source_file
- source_system
- original_description
- normalized_vendor
- transaction_type
- date
- day
- week
- month
- quarter
- year
- amount
- currency
- debit_credit
- account_id
- account_name
- institution
- entity_id
- entity_name
- personal_business
- budget_category
- accounting_category
- tax_category
- TurboTax_category
- tax_form
- tax_line
- IRS_reference
- NAICS_code
- deductible_percentage
- deductible_amount
- business_purpose
- tax_justification
- receipt_available
- receipt_reference
- reimbursement_status
- transfer_pair_id
- duplicate_flag
- review_flag
- reconciliation_status
- classification_confidence
- manual_override
- notes
- created_at
- updated_at

---

# 10. Transaction-Type Logic

Before tax categorization, classify every transaction as one of:

- Purchase
- Income
- Transfer
- Credit Card Payment
- Refund
- Reimbursement
- Interest
- Fee
- Tax Payment
- Investment Contribution
- Investment Withdrawal
- Loan Payment
- Owner Contribution
- Owner Draw
- Payroll
- Other

This classification occurs **before expense categorization**.

Critical historical bookkeeping rule:

### Transfers are not expenses.

Examples:

- Checking → credit card
- Checking → savings
- Personal → business
- PayPal → bank
- Bank → brokerage

These must not inflate spending.

Similarly:

### Credit-card principal payments are not expenses.

The underlying purchases are the expenses.

### Refunds

Refunds must be connected to the underlying transaction and reduce the original expense category.

Do not simply delete them.

---

# 11. Budget Categories

Recommended personal categories:

- Housing
- Utilities
- Groceries
- Dining
- Transportation
- Travel
- Health
- Dental
- Fitness
- Entertainment
- Clothing
- Personal Care
- Technology
- Subscriptions
- Education
- Gifts
- Charity
- Dating / Social
- Debt Payments
- Taxes
- Insurance
- Professional Services
- Business Funding
- Savings
- Investments
- Other

Business categories should remain separate.

---

# 12. Business Expense Categories

Prior Return Records bookkeeping used categories including:

- Advertising
- Artist Payments
- Contract Labor
- Studio
- Music Production
- Equipment
- Software
- Marketing
- Event Production
- Travel
- Business Meals
- Professional Fees
- Legal
- Accounting
- Banking Fees
- Distribution Fees
- Royalties
- Publishing
- Memberships
- Office Expense
- Supplies
- Rent
- Education
- Communications
- Web Hosting
- Insurance
- Other Business Expense

---

# 13. Tax Categorization Framework

The prior bookkeeping methodology should be preserved.

The core principle is:

> Accounting classification and tax deductibility are not the same thing.

Each transaction should have:

### Budget Category
What the spending represents economically.

### Accounting Category
Where it appears in the entity's books.

### Tax Category
How it is proposed to be treated on the tax return.

### Tax Justification
Why the transaction qualifies or does not qualify.

### Deductible Percentage
Example:

- 100%
- 50%
- 0%
- Mixed / Review

---

# 14. Prior Tax Rules to Preserve

These were operating rules used in prior Return Records bookkeeping and should be implemented as classification logic, while leaving final tax treatment reviewable by a CPA.

### Ordinary and Necessary Business Expenses
IRC §162 framework.

### Meals
Business meals generally tracked separately and previously modeled at approximately 50% deductibility where properly substantiated.

Required documentation:

- Who
- What
- When
- Where
- Business purpose

### Entertainment
Previously treated conservatively and generally not deductible unless a specific exception applies.

### Travel
Travel must be business-related and appropriately documented.

### Personal Expenses
Do not deduct.

### Home Office
Apartment rent should **not** automatically be classified as business rent.

Home-office treatment requires separate substantiation and allocation.

### Studio Rent
Dedicated studio/business facility costs may be classified separately from home-office expenses.

### Contract Labor
Track recipient and cumulative annual amount.

Create a flag:

`1099_review_required`

### Health Insurance
Do not automatically push employer-subsidized premiums into business expenses.

Self-paid insurance should have separate tax treatment and review.

### Interest
Track interest separately from principal.

### Charitable Contributions
Do not classify personal donations as Schedule C operating expenses.

---

# 15. Schedule C Mapping

For sole-proprietor / disregarded entity activity, preserve historical mappings such as:

- Advertising → Schedule C Line 8
- Contract Labor → Line 11
- Legal & Professional → Line 17
- Office Expense / Software → Line 18
- Business Property Rent → Line 20b
- Supplies → Line 22
- Travel → Line 24a
- Meals → Line 24b
- Bank Fees / eligible miscellaneous expenses → Other Expenses

Do not force S-corporation expenses into Schedule C mapping.

Each entity requires its own tax-form configuration.

---

# 16. S-Corporation / Corporate Support

J. Sherman & Company may require different treatment.

The application should support:

- Payroll
- Salary
- Employer payroll taxes
- Shareholder distributions
- Shareholder contributions
- Business reimbursements
- Accountable-plan reimbursements
- Corporate expenses
- Retirement contributions
- Health insurance
- Basis tracking
- Shareholder loans
- Estimated tax
- Tax-preparation costs

Do not implement personal expenses as corporate deductions simply because the entity exists.

Create separate fields:

- entity_tax_treatment
- expense_owner
- reimbursement_needed
- shareholder_basis_effect
- payroll_related

---

# 17. Tax Dashboard

Create a dedicated Tax Center.

## Tiles

- Gross Business Revenue
- Total Business Expenses
- Estimated Net Business Income
- Deductible Expenses
- Non-Deductible Expenses
- Expenses Needing Review
- W-2 Income
- Federal Withholding
- NY Withholding
- NYC Withholding
- Estimated Federal Liability
- Estimated NY Liability
- Estimated NYC Liability
- Estimated Tax Paid
- Projected Refund / Amount Due

### Tax Expense Table

Columns:

- Vendor
- Amount
- Date
- Entity
- Accounting Category
- Tax Category
- Deductible %
- Deductible Amount
- Business Purpose
- Tax Justification
- Receipt
- Review Flag

### Tax Review Queues

Create queues for:

- Missing receipt
- Missing business purpose
- Mixed-use expense
- Potential personal expense
- Meal substantiation
- Contractor / 1099 review
- Duplicate
- Refund mismatch
- Transfer misclassification
- Entity mismatch
- Large transaction
- Unusual vendor
- Missing tax classification

---

# 18. Expense Analytics

Provide:

### Monthly Expense Trends

- Total spend
- Personal spend
- Business spend
- Fixed spend
- Variable spend
- Discretionary spend
- Tax-deductible spend

### Category Concentration

Show:

- Top categories
- Top merchants
- Largest transactions
- Recurring subscriptions
- Categories growing fastest
- Categories declining

### Merchant Analysis

Normalize merchants so variations resolve to one vendor.

Example:

`UBER *TRIP`
`UBER`
`UBER TECHNOLOGIES`

→ `Uber`

---

# 19. Year-over-Year Comparison

Historical comparison is a core requirement.

Support:

- 2023
- 2024
- 2025
- 2026
- 2027 forecast

Compare:

### Income
- Total
- Salary
- Business
- Passive
- Other

### Expenses
- Total
- Per category
- Personal
- Business
- Fixed
- Variable

### Cash Flow
- Net monthly
- Annual surplus/deficit

### Assets
- Cash
- Investments
- Retirement
- Business assets

### Debt
- Credit cards
- Student loans
- Other

### Credit
- Score
- Utilization
- Revolving debt

### Tax
- Gross income
- Taxable income
- Business deductions
- Withholding
- Effective tax rate
- Refund / balance due

---

# 21. Credit and Debt Dashboard

This should be a major module.

Create a monthly `credit_snapshot` table.

Fields:

- snapshot_date
- bureau
- score
- score_model
- total_credit_limit
- total_revolving_balance
- utilization
- collections_count
- delinquency_count
- hard_inquiries
- notes
