# Can your shop afford to take this job?

**Woodshop Estimator** is a browser-based decision-support tool that helps small businesses determine whether a proposed job is profitable, achievable and financially feasible before accepting it.

A profitable order can still create a cash shortage when suppliers and staff must be paid before the customer settles the balance. Traditional profit calculations do not account for when money enters and leaves the business.

The application evaluates profit margins, operational capacity, delivery deadlines and payment schedules, then provides one of three decisions:

- **Yes:** All required checks pass under the entered assumptions.
- **No:** At least one required check fails.
- **Needs review:** No known failure exists, but required information is missing.

When funding is the problem, the application evaluates alternative payment terms.

[Portfolio walkthrough](https://www.hsiangyang.com/en/projects/woodshop-estimator) · [Run locally](#run-the-app-and-checks) · [Try the negotiation](#try-the-negotiation) · [Compare five offers](#compare-five-offers) · [Explore the design](docs/design.md)

## Example: The walnut media console

A customer offers **$19,660** for a fictional walnut media console, due in four weeks.

- **Estimated cost:** $16,707.20.
- **Estimated profit:** $2,952.80.
- **Payment terms:** 30% deposit on acceptance, with the remaining balance paid seven days after delivery.
- **Available funds:** $8,000.

Despite meeting the target profit margin and confirmed delivery requirements, the job creates a **$678 funding shortfall** before the final payment arrives.

| Day | Payment event | 30% deposit | $6,576 deposit |
| --- | --- | ---: | ---: |
| 0 | Customer pays deposit | $5,898 | $6,576 |
| 1 | Materials payment ($7,536) | −$1,638 | −$960 |
| 21 | Payroll ($7,040) | **−$8,678** | **−$8,000** |
| 35 | Customer pays remaining balance | $5,084 | $5,084 |

The figures show cumulative cash flow for this job, not the shop's bank balance or accounting profit. Previously purchased materials ($864 of walnut already on hand) and allocated overhead contribute to the estimated cost without creating additional payments in this example.

<a id="test-a-larger-deposit"></a>

### Finding a feasible counteroffer

The shop must advance $8,678 ($7,536 + $7,040 − $5,898) before receiving the final payment. With only $8,000 available, the original order is financially infeasible.

The application suggests increasing the upfront deposit from **$5,898 to $6,576**, reducing the remaining payment from $13,762 to $13,084.

This eliminates the funding shortage without changing the selling price, delivery deadline or estimated profit.

![Deposit counteroffer showing how an additional $678 upfront resolves the funding shortage without changing the total selling price.](docs/deposit.png)

[Follow the detailed payment calculations](docs/console-deposit.md).

## Try the negotiation

Start the application using the instructions below. The fictional woodworking example is preloaded. Enter monetary amounts without commas or currency symbols.

1. **Evaluate the original offer.** At three weeks and $15,000, the decision is **No** because the offer is below cost and the delivery requirements cannot be met.
2. **Negotiate the price and deadline.** Change **Delivery window** to four weeks and **Client offer** to $19,660. The decision becomes **Needs review** until the available work hours are confirmed.
3. **Confirm operational capacity.** Enter 120 usable bench hours and 44 usable booth hours after the walnut arrives, and set **Bench before booth** to **Yes**. With the sample's original 40% deposit and $9,000 available, the decision becomes **Yes**.
4. **Evaluate revised payment terms.** Change the deposit to 30% and available funds to $8,000. The decision becomes **No**, and the counteroffer identifies the $678 funding shortage.
5. **Test the counteroffer.** Change the deposit type to a fixed amount and enter $6,576, keeping the deposit on day 0. The decision becomes **Yes**. A deposit of $6,575.99 remains insufficient.

The counteroffer is a proposal. It does not modify the original estimate or commit the owner to an order.

## Compare five offers

Using the same fictional job, a 40% upfront deposit on day 0 and $9,000 in available funds, the application evaluates different prices and delivery deadlines.

| Delivery | Client offer | Decision | Reason |
| --- | ---: | --- | --- |
| 3 weeks | $15,000 | **No** | Below cost and insufficient production time. |
| 3 weeks | $19,660 | **No** | Profitable, but delivery requirements cannot be met. |
| 4 weeks | $15,000 | **No** | Delivery is feasible, but the offer is below cost. |
| 4 weeks | $19,660 | **Yes** | Profitability, capacity, delivery and funding checks all pass. |
| 4 weeks | No offer entered | **Yes (projected)** | Suggested quote of $19,656 based on a 15% target profit margin. |

For three-week delivery, assume 120 usable bench hours followed by 27 usable finishing booth hours. For four-week delivery, assume 120 bench hours followed by 44 booth hours. Reconfirm available working hours and their sequence whenever the delivery window changes.

### Why three weeks falls short

The materials take 12 days to arrive, and production requires another 10 days. The earliest completion is therefore day 22, one day beyond the three-week deadline. The finishing booth also has only 27 usable hours against the 32 required.

Extending the deadline resolves the scheduling constraints once availability is confirmed, but it does not make an unprofitable offer profitable.

<details>
<summary>View the declined and confirmed estimates</summary>

**Declined — three weeks at $15,000**

![Declined estimate showing insufficient finishing capacity, an unmet delivery deadline and a financial loss.](docs/seeded-no.png)

**Confirmed — four weeks at $19,660**

![Confirmed estimate showing that profitability, operational capacity, delivery timing and funding requirements are satisfied.](docs/seeded-yes.png)

</details>

### Check funding again before lowering the price

A lower selling price also reduces the upfront payment when the deposit is percentage-based.

With a 40% deposit, the $19,660 offer requires $6,712 in available funds. Reducing the price to $19,656 increases the funding requirement to $6,713.60, even though the offer still meets the target margin.

This demonstrates why profitability and cash-flow feasibility must be assessed together.

## Engineering highlights

- **Deterministic decision engine.** Evaluates profitability, operational capacity, delivery timing and cash availability using transparent business rules. Distinguishes confirmed failures, missing information and invalid inputs.
- **Cash-flow-aware negotiation.** Separates accounting costs from actual payments and evaluates alternative deposit terms without modifying the current estimate.
- **Reusable financial architecture.** Woodworking and catering demonstrate how different industry-specific operational rules can share the same financial decision engine.
- **Historical cost comparison.** Compares estimated and actual costs for completed jobs. With at least five eligible comparable jobs, the application uses up to ten recent comparisons to calculate a separate planning quote. This does not predict future costs, use machine learning or alter the current decision.
- **Minimal-disclosure local helper.** An optional browser-local simulation (no external AI or LLM service) previews only fixed trade topics or yes/no check results and requires explicit per-action approval.
- **Reliability and local data storage.** Uses integer-cent monetary calculations, explicit rounding rules and **305 Vitest unit tests + 147 Playwright browser tests** (running on Node.js 24 in CI). Calculations run locally in the browser, and owners can explicitly save estimates and settings on their device.

The application provides decision support based on the supplied information. It does not independently verify funds, reserve resources or guarantee delivery. Saved data remains local to the browser profile, without cloud synchronization or backup.

## Run the app and checks

Install Node.js 24, then run the following commands from the project directory:

```sh
npm ci
npm run dev
```

Open the local address displayed in the terminal. Once loaded, the application can perform calculations offline.

### Automated tests and build

Stop the development server with `Ctrl+C` before running the following checks:

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The project uses React, TypeScript, Vite, Vitest and Playwright.

The production build checks TypeScript types and generates static files in `dist/`. Keep `dist/THIRD-PARTY-NOTICES.txt` with distributed files.

An existing Chromium installation can be configured using `BROWSER_EXECUTABLE` instead of downloading another browser. Browser tests use local port 3000.

## Further technical documentation

- [Deposit case study](docs/console-deposit.md) — detailed payment calculations, funding boundaries and alternative deposit scenarios.
- [Design and calculations](docs/design.md) — architecture, decision rules, financial calculations, trade-specific requirements, local storage, historical comparisons and optional assistance experiments.

## Project use

This portfolio project has no open-source license. Third-party dependencies retain their own licenses.
