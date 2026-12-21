# How the shop estimate works

Start with the [fictional console](../README.md#try-the-negotiation). The [deposit case study](console-deposit.md) traces a one-cent decision from payroll through the implementation and tests.

## How a quote becomes a decision

At $19,660 with 30% down and $8,000 available, the console passes its 15% margin check and still leaves the shop $678 short on payday. The estimator keeps **costs** and **cash payments** separate so the owner can tell which terms to change. For example, $864 of walnut already on the shelf counts toward the cost of this job. Charging it again on the cash timeline would overstate the deposit needed.

| Stage | What happens to the console order |
| --- | --- |
| [Read the form](../src/App.tsx#L141-L176) | React keeps the owner’s edits visible. Only a valid estimate reaches the decision panel and counteroffer. |
| [Prepare the trade](../src/woodworking.ts#L8-L13) | The woodworking rules price materials and labour, assign payment dates and check the hours available after the walnut arrives. |
| [Evaluate the terms](../src/finance.ts#L74-L96) | The shared calculation checks the price against costs, builds a payment plan and compares the largest cash deficit with available funds. |
| [Try a counteroffer](../src/negotiation.ts#L24-L68) | The same calculation runs with a different deposit. The panel can show **Yes** for the proposal while the current order still says **No**. |

### Why share the financial rules?

[Woodworking](../src/decision.ts) checks bench hours and finishing order. [Catering](../src/catering.ts#L120-L133) checks portions and kitchen capacity. Both supply [cost lines, obligations, delivery timing and check outcomes](../src/finance.ts#L5-L16). The financial calculation can therefore evaluate either trade without interpreting a board foot or a portion.

A new trade still needs its own inputs, operating rules and tests. The [financial rules test](../src/finance.test.ts#L4-L32) uses a fictional job with two unnamed operations. When both pass, $1.50 in available funds is enough and $1.49 fails. Leave one operation unconfirmed and even $1.50 yields **Needs review**.

## One decision for the current entries

After the page loads, local TypeScript functions can evaluate the job without a server, a helper response or a successful save. The app distinguishes an invalid entry from an unanswered question.

1. **Validate first.** An invalid edit keeps the entered text visible and shows an error. The current decision, cost, counteroffer and both preview payloads disappear. Helper actions are disabled. Try `24.0001` board feet or clear the required lead time. [Correct all errors](../tests/validity.browser.ts#L51-L77) to recalculate.
2. **No** if any required check fails, even when another answer is unknown. A failure can come from the trade, margin, cash or the absence of any feasible day for required prepayment.
3. **Needs review** if nothing fails and evidence is missing. A blank offer asks for a projected quote. Blank funds leave funding unconfirmed. Zero funds mean the owner cannot advance anything.
4. **Yes** when all checks pass under the entered assumptions. The owner still has to verify stock, bookings, supplier terms and clearing dates. Two jobs could each pass against the same resources.

Consider the $15,000 offer. The shop already knows it would lose money. Extending delivery to four weeks clears the confirmed hours, but the answer stays **No**. Raising the offer to $19,660 removes the known failure. The decision changes to **Needs review** until the owner confirms the schedule. [Compare the offers](../README.md#compare-five-offers) with the [expected checks](../tests/decisionCases.ts#L24-L30).

## Which hours can the owner use?

**Woodworking.** Price usable stock first and import only the shortfall. The [board foot rule](../src/woodworkingInputs.ts#L6-L10) accepts nonnegative multiples of 0.001. With full stock the wait is zero. A [0.001 board foot shortage](../src/verdict.test.ts#L357-L368) still requires the whole shipment wait. A charge that rounds to zero leaves the estimate provisional until the owner checks minimum charges and freight. A confirmed free shipment still needs a release day and transit time.

On supplier credit the order leaves on day 0. With prepayment, transit starts at payment. [Walnut timing](../src/verdict.ts#L66-L86) checks arrival plus elapsed build and finish days against delivery. That allowance adds no labour hours. For the console, 12 + 10 = 22 days. A 28-day window leaves six days to spare.

[Capacity and order](../src/verdict.ts#L134-L155) require enough hours after arrival within each actual window. The bench closes on day 21 even with four weeks for delivery. The booth closes at delivery. A total can prove a shortage before the owner confirms usable time. If both operations are needed, the booth must follow bench work. A skipped operation needs no hours.

**Counterexample.** A 22-day wait and six days to finish add to exactly 28 days. [The bench window has already closed](../tests/schedule.browser.ts#L4-L17). Changing the deadline, requirements, capacity or supply timing invalidates the earlier [schedule evidence](../src/schedule.ts). Returning to the previous window requires confirmation again. Changing only the client offer preserves it.

**Catering.** [Buffet checks](../src/catering.ts#L66-L99) compare whole portions with service capacity, usable kitchen hours with required hours and ingredient arrival plus preparation with the event day. Positive kitchen work needs time after arrival. The sample orders on day 0, receives ingredients on day 1, needs a day of preparation and serves on day 3. Its $480 ingredients, $300 labour and $54 overhead cost $834. A $400 deposit leaves $380 to advance on day 2. [One cent less available fails](../tests/catering.browser.ts#L13-L45) despite $166 profit.

## Price and rounding

Use integer cents for money and [exact decimal arithmetic](../src/money.ts) for quantities. [Console costs](../src/verdict.ts#L14-L42) subtract the stock used before pricing imports and add hours before pricing labour. Round stock, import and labour separately to cents, half up. Apply the fixed 18% overhead to rounded labour, then round half up again. Other materials already use whole cents.

| Cost line | Calculation | Cost |
| --- | --- | ---: |
| Paid stock | 24 board feet × $36 | $864 |
| Imported walnut | 56 board feet × $48 | $2,688 |
| Other materials | Entered directly | $4,848 |
| Labour | (96 + 32) hours × $55 | $7,040 |
| Overhead | 18% × $7,040 | $1,267.20 |
| Total | Sum of rounded lines | **$16,707.20** |

For example, 128.7 hours at $55.05 give $7,084.935, rounded to $7,084.94. [Two splits of the same hours](../src/verdict.test.ts#L281-L297) cost the same. [Fractional stock and imports](../src/verdict.test.ts#L298-L307) each have their own half-cent boundary.

Profit is price less cost. Margin is profit divided by a positive selling price. For a floor of `f` percent, with 0 ≤ `f` < 100, require `price × (100 − f) ≥ cost × 100`. [`prices`](../src/finance.ts#L28-L39) rounds the exact threshold up to cents for the minimum offer, then up to whole dollars for the shop quote. Reject unsafe integer amounts. A zero offer fails even at zero cost. A $0 calculated quote needs a positive offer.

- The console’s $19,655.53 minimum meets 15%. One cent less fails even though both display 15.00%. The quote is $19,656. At $19,660, profit is $2,952.80 and margin displays as 15.02%.
- At a 22.4% floor, $19,271.96 cost requires exactly $24,835. [Add one cent](../src/verdict.test.ts#L199-L212) and the quote rises to $24,836.
- A lower offer shrinks a percentage deposit. [Recheck the advance](../README.md#check-funding-again-before-lowering-the-price) at each proposed price.

## Cash and negotiation

Start at zero on acceptance day. Take one fixed deposit up to the price or [round a percentage deposit](../src/receipts.ts#L41-L55) to cents once, half up. For example, 50% of $0.05 leaves a $0.03 deposit and $0.02 balance. Receive the deposit by delivery and the exact remainder on delivery plus the agreed delay.

Use payment dates for bills. Pay bills before counting same-day receipts. Follow all events through the last payment, even after the client settles. The greatest deficit is the shop’s required advance. Paid stock and allocated overhead affect profit without another bill. An explicit overhead payment affects cash only.

A missing day for a nonzero payment leaves the final peak and deposit advice unavailable. [Funding](../src/funding.ts) can still prove a shortfall using optimistic dates for missing receipts and omitting undated expenses. For an undated required supplier prepayment, it tests feasible on-time days with the charge included. Even the lowest possible advance can exceed the shop’s funds. A possible day cannot confirm the owner’s terms.

The [deposit trial](../src/negotiation.ts#L24-L63) checks whether moving cash forward can cover the gap while reducing the later receipt by the same amount. It retests the revised terms. A deficit before the deposit clears may require earlier payment. A deficit after the final receipt cannot be fixed by splitting the same price differently. The trial leaves the working entries intact.

### When does a larger deposit help?

At $19,660 with 30% down, the customer pays $5,898 upfront and $13,762 later. Moving $678 from the second receipt to the first gives the shop exactly enough cash on day 21. Both receipts still add up to $19,660. [The browser test](../tests/cash.browser.ts#L43-L67) checks that the original entries stay put until the owner changes them and that $6,575.99 still fails.

Timing limits the proposal. With $7,000 available and a deposit due on day 1, supplier bills of $7,536 leave the shop $536 short **before** the deposit clears. Raising the amount alone cannot help. [Moving the deposit to day 0](console-deposit.md#what-if-the-deposit-arrives-later) changes which bills it can cover.

## Two optional previews

The helper is a local simulation. Fixed examples let the owner inspect the exact input and repeat the same request. The helper cannot interpret a real enquiry. The owner can always choose a trade manually, and the financial decision never depends on a suggestion.

[Trade topics](../src/disclosure.ts#L4-L18) come from fixed examples. The only categories are `furniture`, `food` and `ambiguous`. A mixed request supplies both trade categories. Unclear requests can prompt one question. An unsupported example supplies no topics. [A lunch example with 24 meals](../tests/suggestion.browser.ts#L70-L119) can suggest catering. The owner separately confirms replacing the form with the 60-portion template.

[Check outcomes](../src/disclosure.ts#L20-L44) come from the decision. The helper gets predefined booleans for capacity, timing, margin and funding. An unknown has a false known flag and no outcome. Customer notes, amounts, quantities and explanations stay outside these inputs.

Both previews start off. [Approval](../src/DisclosurePanel.tsx#L25-L74) belongs to one current input and one attempt. Changing the estimate clears any pending confirmation. Changing **Demo request** clears only the confirmation for **Suggest a trade**. Editing **Customer notes** leaves either confirmation open. A [failed explanation](../tests/disclosure.browser.ts#L324-L351) still appears in local activity and leaves manual estimation available. Reload clears activity and resets permissions. This simulation measures no real-world classification accuracy.

## What happens when two tabs edit a saved job?

[Explicit local saves](../src/SavedWork.tsx) use [IndexedDB](../src/localRecords.ts). Keep the installation’s storage identifier stable across upgrades. Reopening a stored estimate gives a historical snapshot and a working copy requiring fresh availability and funds. [Deleting settings](../tests/local.browser.ts#L16-L70) leaves copies inside estimates. Changing a URL path offers no storage isolation. Use a dedicated origin and profile. Losing access to storage can leave only unsaved estimation available.

The app stores actual costs with their estimate so deleting an estimate removes both together. When saving an edit to actual costs, [one read/write transaction](../src/localRecords.ts#L59-L84) compares the stored estimate and prior costs with the versions the editor opened. If another tab changed the costs or deleted the job, the write fails. This protects the newer record even if a notification never arrives. [The two-tab test](../tests/actuals.browser.ts#L371-L395) checks both cases.

## Which jobs count?

Each estimate can have one editable set of actual costs. [Compare like costs](../src/actuals.ts) including consumed stock and overhead calculated on actual labour. Variance equals actual cost minus original cost. Divide by original cost for percentage variance unless it is zero. Use the device’s local calendar. A missing date means unfinished. A future completion cannot qualify.

**Try a fifth job.** In a fresh profile, save four copies of the confirmed console and record completed, unchanged work for each. Enter a completion date through today, stock `864`, imported walnut `2688`, other materials `4848` and labour `7040`. Each actual total equals $16,707.20. Set **Import unit price** to `0` for a fifth console with the same shortage. Leave free shipment unconfirmed. Save that provisional $14,019.20 estimate and enter the same actual costs. The $2,688 difference can reflect the missing bill. [The count stays at four](../tests/actuals.browser.ts#L558-L620) even after editing that bill. Reload, then repeat the confirmed console with the original $48 import rate and matching actual costs to reach five and a 1.00× factor.

[Filter before ranking](../src/learning.ts#L30-L42). Match trade, template ID and version and formula version. Require a complete, dated, unchanged-scope comparison against a positive, fully priced original. A fully priced job declined for lack of funds can qualify if later completed. A provisional original stays excluded. Use up to ten eligible jobs by most recent completion, with lower local IDs first on ties.

[Planning](../src/learning.ts#L52-L73) starts at five. Average each job’s actual-to-original cost ratio with equal weight. Keep exact fractions until multiplying by the new unadjusted estimate, then round the result once to cents, half up. The optional planning quote applies the same floor to that cost. [The working estimate and cash flow stay separate](../tests/actuals.browser.ts#L622-L655). The comparison cannot forecast costs or identify when additional payments would fall.
