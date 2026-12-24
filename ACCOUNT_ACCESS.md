# Account access and source inventory

## Preferred live feed: Era Automate

Jonathan reported using Era Automate on November 13, 2026. Treat Era as the first route for current bank, card, and investment activity. Jonathan confirmed that Bank of America and Chase are connected in Era. Thirteen other services are reported as available in Era, but connection status was not confirmed. Twelve services are reported as unavailable. Era transaction dates, source descriptions, pending status, and statement availability remain to be checked against each original institution. Payment processor gross sales, payroll detail, royalty statements, healthcare claims, and credit reports may still require direct exports.

Era's MCP endpoint is `https://context.era.app/mcp` and supports OAuth. Its REST API uses a scoped API key with `banking:read` for `GET /banking/accounts` and paginated `GET /banking/transactions`. Create a read-only key in Era's API Keys screen only if an automated dashboard import is needed. Store it in a local secret or protected server environment; never paste it into chat, commit it, or place it in browser code. Era's API is in beta and keys expire, so a refresh workflow needs key rotation. The API reports whether a plan history window hides older transactions; check those fields before claiming complete coverage. Era does not replace the original historical source files or statement reconciliation.

Official references: [Era Context MCP](https://era.app/help/mcp-server-era-context/) and [Era API](https://era.app/docs/era-api/).

Checked November 13, 2026. These are files already present in `~/Downloads/Expense Reports`, not confirmation of the newest statement available at each provider. Direct provider accounts have not been authenticated for Codex. A connected Google Drive copy of the PNC Spend statement through October 7 was also reviewed and reconciled to 20 rows in the local PNC CSV.

The dashboard now indexes 269 local and connected Drive source files, but a filename is not proof that its transactions have been extracted. The staged ledger has 25,933 dated rows across 2014–2026, including 802 rows from 2026 card PDFs. The 2017 budget workbook supplies no dated actual transactions; 2018 has only 18 dated rows in the available budget files. These two years need original bank and card activity exports. Most account statements across the 12-year period still need transaction extraction and reconciliation.

## Era coverage supplied by Jonathan

Updated November 13, 2026. Availability and connection status are **user-reported**. Only Bank of America and Chase are confirmed connected; connection does not yet establish complete transaction or statement coverage. A merchant appearing in a bank feed is not the same as a direct connection to that merchant's portal.

| Service | Era status | Validation needed |
| --- | --- | --- |
| Alma | Unavailable | Manual billing/claims export |
| American Express | Available; connection unconfirmed | Confirm card accounts and transaction range |
| Bank of America | Connected | Confirm card/bank accounts, latest dates, and statement coverage |
| Chase Bank | Connected | Confirm Sapphire and Amazon accounts separately and their date ranges |
| Equifax | Unavailable | Export consumer report directly |
| Experian | Unavailable | Export consumer report directly |
| Fidelity Investments | Available; connection unconfirmed | Confirm brokerage, retirement, and cash account coverage |
| Amtrak FNBO | Available; connection unconfirmed | Confirm the specific Amtrak card appears |
| Apple Card Goldman Sachs | Available; connection unconfirmed | Confirm Apple Card transactions and statements |
| Groover | Unavailable | Manual payout and fee export |
| Gusto | Available; connection unconfirmed | Confirm payroll/paystub data, not just a bank deposit |
| Macy's Card | Unavailable | Export card statements and transactions directly |
| Nelnet | Unavailable | Export loan payments, principal/interest split, and statements directly |
| One Medical | Unavailable | Manual billing/claims export |
| PayPal | Unavailable | Export gross activity, fees, refunds, and payouts directly |
| PNC Bank | Available; connection unconfirmed | Confirm all relevant checking/business accounts |
| Revolut | Available; connection unconfirmed | Confirm account and transaction coverage |
| SharePro | Unavailable | Manual royalty/payout export |
| Square | Unavailable | Export gross payments, fees, refunds, and payouts directly |
| Guitar Center Synchrony Bank | Available; connection unconfirmed | Confirm the specific Guitar Center card appears |
| Nordstrom Card TD Bank | Available; connection unconfirmed | Confirm the specific Nordstrom card appears |
| The Orchard | Unavailable | Manual royalty/payout export |
| TransUnion | Available; connection unconfirmed | Check whether consumer report content is actually supplied |
| TuneCore | Unavailable | Manual royalty/payout export |
| United Healthcare | Available; connection unconfirmed | Check whether member claims and reimbursements are actually supplied |
| Vanguard Investments | Available; connection unconfirmed | Confirm brokerage/retirement accounts and activity |
| Venmo | Available; connection unconfirmed | Confirm gross payments, fees, refunds, and transfers |

The [Equifax Pipedream page](https://mcp.pipedream.com/app/equifax) currently says it has no available tools. Experian describes its Connect API as a developer credit-sharing platform, with authenticated production access. UnitedHealthcare describes its linked API as a provider workflow requiring registration and approval. The TransUnion link could not be verified as access to a US consumer credit report. None of these three developer API links is itself an MCP server. Keep their documents in the source inventory, not the spending ledger, unless actual transactions or reimbursements are present.

| Provider | Local files found | Next data to obtain |
| --- | --- | --- |
| Alma | `Alma.xlsx` | Current billing/claims export, if relevant |
| American Express | Statements through October 11, 2026 | Newer statement and transaction export |
| Bank of America | Statements through October 7, 2026 | Newer statement and transaction export |
| Chase Bank | Sapphire statement through September 23, 2026 | Newer Sapphire and Amazon statements, each account separately |
| Equifax | 11 credit-report PDFs | Latest report; informational, not spending |
| Experian | Report-summary PDF | Latest report; informational, not spending |
| Fidelity Investments | No local files in this folder | Transaction and contribution history, statements |
| First National Bank of Omaha | Statements through September 17, 2026 | Newer statement and transaction export |
| Goldman Sachs / Apple Card | Statements through September 2026; CSV through October 15 | October statement and newer transactions |
| Groover | 2 PDFs | Payout and fee transaction export |
| Gusto | `paystubs.pdf` | Current paystubs/payroll history and W-2 when available |
| Macy's Card | 2 portal PDFs | Latest statement and transactions |
| Nelnet | Lively commuter PDF only; no Nelnet loan statement found | Loan payment history, principal/interest split, statement |
| One Medical | `One Medical.xlsx` | Claims/billing history, if relevant |
| PayPal | Activity and summary PDFs | Detailed CSV activity and account reports |
| PNC Bank | CSV through October 14 and PDFs; Drive statement through October 7 | Transactions after October 14 and newer statement |
| Resolut | No local files | Clarify provider/account, then export activity |
| SharePro | 23 PDFs and one non-PDF file | Royalty statement and payout export |
| Square | No local files | Balance, transfer, payment, fee, and refund reports |
| Synchrony Bank | No local files; local folder is misspelled `Syncrhony Bank` | Latest statements and transaction export |
| TD Bank | No local files | Latest statements and transaction export |
| The Orchard | No local files | Royalty and payout statements |
| TransUnion | No local files in this folder; Drive has a March 2026 report | Latest report; informational, not spending |
| TuneCore | No local files | Royalty and payout statements |
| UnitedHealthcare | No local files | Claims and reimbursement history |
| Vanguard | No local files | Retirement/brokerage statements and activity |
| Venmo | No local files | Detailed transaction CSV |

## How to grant access without sharing passwords

1. Open the provider's official site or app yourself and sign in. Enter password, passkey, and multifactor codes in the provider's own sign-in screen. Do not paste them into chat or a file for Codex.
2. If Codex browser access is available, leave the signed-in account tab open and identify the account to work on. Codex can then navigate visible pages and download exports through that session. Some providers may block automation or require you to complete extra verification directly.
3. If browser access is unavailable, download the latest statement PDF plus a transaction CSV (when offered) to `~/Downloads/Expense Reports/<Provider>/<Year>/`. Keep the original filenames and statement periods. Start with 2017 and 2018 for the historical gap, then the latest 12 months for each account. For cards, obtain both statement PDF and activity export; for royalties and payment platforms, obtain gross activity, fees, refunds, and payout reports; for loans, obtain principal/interest breakdowns.
4. Codex can then inventory, deduplicate, reconcile, and load verified data into the private dashboard pack. The current Vercel deployment contains a private compressed pack and requires Vercel sign-in.

For entity-level tax attribution, place formation/election notices, EIN letters, payroll reports, 1099s, W-2s, K-1s, and prior returns in `~/Downloads/Expense Reports/Entity Documents/<Entity>/<Year>/`. This is especially important for the reported S corporation: its exact legal name, Form 2553 effective date, payroll, and K-1 have not been verified. Keep receipt files under the same provider/year folder as their transactions when possible.

The American Express URL supplied in chat is a public card-marketing link, not an authenticated statement page. Use your own official Amex sign-in path for account data.

## Portal links received

The supplied links cover Bank of America, Chase, Equifax, Experian, Fidelity, FNBO, Goldman Sachs, Groover, Gusto, Macy's, Nelnet, One Medical, PayPal, PNC, Revolut, SharePro, Square, Synchrony/Guitar Center, Nordstrom, The Orchard, TransUnion, TuneCore, UnitedHealthcare, Vanguard, and Venmo. They identify where to begin an account session; none is a credential or grants account access by itself.

- `Resolut` in the earlier list refers to **Revolut** based on the new `revolut.com/en-US/` link.
- **Nordstrom** was added in the new links; there is no Nordstrom folder in the current local expense-report inventory.
- The **Goldman Sachs** corporate homepage is not the Apple Card statement interface. [Apple Support](https://support.apple.com/en-kw/102284) directs cardholders to Apple Wallet or `card.apple.com` for statements and transaction exports.
- The supplied **UnitedHealthcare** link is a plan-acquisition page. [UnitedHealthcare's member page](https://www.uhc.com/member-resources/myuhc-member-website) identifies `myuhc.com` for claims and benefit records.
- The supplied **Fidelity** URL is an open-account campaign page; use the existing-account sign-in reached from `fidelity.com`.
- The text `TuneCorehttps://...` is malformed as a URL. Navigate from `tunecore.com` to the account sign-in rather than relying on that string.
- The **Amex**, **Gusto**, and **PayPal** URLs include advertising or referral parameters. Their base official domains are sufficient starting points; do not copy tracking URLs into the dashboard.
