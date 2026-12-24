> **Repository notes.** This is the `financial-management` repo, and its root is the finance dashboard. It's deployed on Vercel as `financial-record-dashboard`, protected by Vercel Authentication (sign-in required). The transaction ledger (`data/seed*.json*`), the extracted statement text (`statement_pages.json`), and the data folders in the two deployment builds are kept **out of git on purpose** (see `.gitignore`). They exist only in `~/outputs/finance-dashboard`. To rebuild them from source exports, run `build_data.py`, `history_data.py`, and `statement_summaries.py`.

# Jonathan Sherman's Financial Overview

Editable dashboard for reviewing 2014–2026 source rows alongside reported year summaries and 2026 activity. It uses no external runtime library. Transaction edits, CSV imports, and tax-scenario inputs stay in the browser's IndexedDB until exported. The protected Vercel deployment loads the compressed private data pack automatically after Vercel sign-in.

The visual theme is in `turbotax-theme.css`: a TurboTax-inspired white and red palette, bold sans serif headings, rounded controls, and plain-language tax guidance. It uses the local `Avenir Next` font when available, with system fallbacks. The proprietary “Avenir Next for Intuit” font is not bundled. No TurboTax logo or Intuit assets are used.

## Open

From this folder, run:

```bash
python3 -m http.server 8766 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8766/`. If port 8766 is busy, choose another port and use that number in the URL. Opening `index.html` directly as a file will not load `data/seed.json` in most browsers.

## Update transactions

### Era Automate live feed

Jonathan uses Era Automate as the preferred live account feed. Era's read-only `banking:read` API can list accounts and page through posted transactions. The API key must be used in a local import process or protected server function, never in this static dashboard's JavaScript or published data pack. Era also offers an OAuth-based MCP server at `https://context.era.app/mcp` for interactive analysis. The current dashboard is **not yet connected to Era**; its existing CSV import and browser data pack remain the ingestion path until account access and field mapping are validated. Reconcile Era rows against original statements and retain the 2014–2026 source files for history and audit support.


Use **Activity ledger → Import CSV**. The importer accepts the included PNC format, the Apple Card export format, or a CSV dated 2014–2026 with these headers:

```csv
date,original description,vendor description,business statement,amount,account,category,turbotax category,expense type,naics code,irs code,type
2026-11-13,Example purchase,Example vendor,Purpose not established,25.00,Example card,Groceries,Personal expense - review,Needs review,Industry review required,Review - tax treatment to confirm,expense
```

`type` is `expense`, `income`, `transfer`, `refund`, `tax_refund`, `reimbursement`, `credit`, or `review`. This accounting type is distinct from the tax-oriented `expense type` field (`Business`, `Personal`, `Mixed`, `Needs review`, `Income`, or `Excluded`). Standard CSV amounts may be signed or unsigned; `type` controls inclusion in tracked spending. The 2026 activity metrics only use 2026 rows. Exact transaction keys already present are skipped during import. Matching keys already present in source data stay visible for review because same-day repeated purchases can be legitimate. Optional columns include `entity`, `source tax label`, and `receipt status`.

Edit any ledger row in place or add a manual row. Month, quarter, and year are derived from the date in the 14-column tax export. All 2026 classification fields have provisional values; `Needs review` and `Industry review required` are explicit uncertainty markers. Select **Export 14-column ledger** for spreadsheet review, and **Export backup** for a complete JSON backup. Browser storage is specific to the browser and profile, so the backup is the portable copy. To restore it on the hosted dashboard, select **Load data pack**. A newer protected seed version merges matching edited rows and manually imported rows by ID.

## Rebuild source data

`build_data.py` reads two local 2026 CSV exports and the 2025 expense workbook. `history_data.py` stages dated rows from selected 2016, 2019, 2022, 2023, and 2024 workbooks, using only the rows belonging to each year to avoid repeating carried-forward master tables. It inventories local source files and 164 files in connected Drive folders recorded in `drive_inventory.json`. `statement_summaries.py` checks 38 card PDF summaries and stages 802 Bank of America, Chase, FNBO, and Apple Card rows after matching the applicable statement activity totals. `tax_evidence.py` reconciles Gusto Thread AI paystubs to PNC deposits. `categorize_2026.py` classifies 2026 transaction types, matches merchants to 2025 workbook patterns and 2026 vendor rules, and records uncertain categories without asserting business use. The build writes `data/seed.json` and a compressed `data/seed.json.gz`. Run it after changing those source files or source definitions:

```bash
python3 build_data.py
```

The script does not read or transmit browser edits. Export them first if you need to preserve them outside the browser. The private pack is about 13 MB, so the browser uses IndexedDB rather than localStorage for persistence. Loading a new pack keeps matching edited rows and manual/imported rows by ID; use an exported backup for a portable copy.

## Protection of the published dashboard

The production Vercel project uses Vercel Authentication for **all deployments**. An unauthenticated request redirects to Vercel sign-in. Its deployment bundle contains the compressed private pack so all years, statement checks, and tax evidence load without a manual file selection. Do not disable deployment protection while that pack is deployed. People with authorized access to the Vercel project may be able to view the source pack. The app has no transaction upload endpoint; browser edits remain in IndexedDB and should be exported as backups. The HTML Content Security Policy limits network connections to the site itself.

## Current method

- **History:** The 2021–2025 reference series is transcribed from the five-year P&L chart in the March 18, 2026 tax worksheet summary PDF. The 2023 and 2024 budget summaries are presented separately because their figures differ. The same 2025 worksheet has distinct W-2 and Schedule C expense views; they are not summed. The ledger also stages 2,488 dated 2025 rows from the local expense workbook as `review` records. They are excluded from reported annual totals until reconciled.
- **Candidate charge charts:** The overview mix, past-year candidate-charge column, and breakdown explorer exclude rows classified as income, payments, transfers, retirement/investment movements, loans, and cash advances. For historical `review` rows only, likely repeated workbook entries with the same date, account, amount of at least $100, and matching first 15 normalized merchant characters are collapsed in charts. The ledger still preserves every source row. This reduces the 2023 chart from $493,122.38 raw row volume to $83,829.15 in provisional charges and the 2025 chart from $585,509.79 to $104,499.11. These chart totals are neither net of refunds nor reconciled annual spending.
- **2026:** The private pack has 1,052 dated rows from PNC and Apple CSVs plus staged Bank of America, Chase, FNBO, and Apple Card PDF activity. Recorded spend from those available accounts is $41,982.37, net of purchase refunds; payroll and other recorded receipts are $65,183.01. These are partial account totals, not a complete personal budget or tax return. Transfers, card and loan payments, tax refunds, reimbursements, and statement credits are separate from spending or earned receipts. Every 2026 row has a provisional category, TurboTax category, tax type, industry field, and IRS review label. Sixteen rows use the broad `Miscellaneous purchases` fallback. All 2026 business purposes and deductions need evidence.
- **Coverage:** The full ledger has 25,933 dated rows. For 2014–2016, it stages the transaction table in the 2016 workbook once. For 2020–2022, it stages the carried-forward table in the 2022 workbook once. 2017 has a monthly budget plan but no dated local transaction ledger. 2018 has 18 dated rows in the 2019 workbook plus a budget plan. The other historical years remain unreconciled. The source amount charts sum absolute row amounts and are not verified spending totals.
- **Statement checks:** Thirty-eight 2026 card PDF account summaries reconcile arithmetically, plus the PNC Spend statement for September 9–October 7. Bank of America has 135 staged rows, Chase has 148, FNBO has 39, and seven Apple Card months have 480. Each extracted activity section matches its PDF total. American Express, Apple Card April and September, and older account statements still need transaction extraction. The PNC check matches 20 dated CSV rows to its additions and deductions.
- **Tax review:** The full 14-column ledger is visible horizontally and exportable. Five user-corrected business entities have separate attribution controls and a 20-column accounting export. Historical source tax labels remain distinct from verified tax treatment. The 2026 federal projection uses the user-supplied WEF, Thread, unemployment, and Densu periods and pay rates. WEF and Densu salary is prorated by calendar day; Thread uses the observed Gusto paystub federal wage proxy through October 15 with no additional checks projected after the reported October 2 end date; unemployment is prorated by month. A $223.70 observed Groover net deposit is included as a minimum known business receipt. Jonathan reported that 100% of 2026 expense rows have business use. The tax forecast uses the $42,329.02 gross expense ledger less $346.65 in refunds or reversals ($41,982.37 net), then shows zero-deduction, 50%-meals-adjusted, and full-cost mathematical scenarios. At 15% assumed federal withholding on WEF and Densu wages, the meals-adjusted scenario yields a conditional $9,021.77 federal refund. Only $6,126.99 of Thread withholding is documented. Business-use assertion does not establish immediate deductibility, allocation to one of the five entities, or an allowable S-corp loss. Final W-2 and 1099-G amounts, additional business revenue, entity returns, credits, NY/NYC tax, and special provisions can change the result.

See [EVIDENCE.md](EVIDENCE.md) for source observations and reconciliation issues.
See [ACCOUNT_ACCESS.md](ACCOUNT_ACCESS.md) for the provider inventory and secure sign-in/export workflow.
