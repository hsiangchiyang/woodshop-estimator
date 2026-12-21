# Can your shop afford to take this job?

A customer offers **$19,660** for a walnut media console due in four weeks. You expect **$2,952.80 in profit**. Can you take 30% down and still make payroll?

**No.** In this fictional job, you pay suppliers on day 1 and the crew on day 21. The customer pays the balance on day 35. By payday you need $8,678 of your own money and have $8,000 available.

**Ask for a $6,576 deposit when the customer accepts.** That moves $678 forward from the final payment and closes the gap without changing the price, deadline or profit.

Woodshop Estimator runs in your browser. Try a price and deadline, check the work against the hours you have, and see which terms you could negotiate before committing.

[Run locally](#run-the-app-and-checks) · [Try the negotiation](#try-the-negotiation) · [Compare five offers](#compare-five-offers) · [Follow the payments](docs/console-deposit.md) · [Explore the design](docs/design.md)

![The counteroffer raises the deposit by $678 to $6,576. The shop advances a total of $8,000 by day 21 and collects $13,084 on day 35.](docs/deposit.png)

## Try the negotiation

[Start the app](#run-the-app-and-checks). The sample opens on the customer’s first offer. Allow 60–90 seconds and enter amounts without commas or dollar signs.

1. **Check the deadline.** Start at **3 weeks** and **$15,000**. The decision is **No**. In **Job details**, change only **Delivery window** to **4 weeks**. Still **No**. You’d lose $1,707.20.
2. **Raise the price.** Set **Client offer** to `19660`. The decision becomes **Needs review**. The shop has to confirm which hours it can use after the walnut arrives.
3. **Confirm the work.** Under **Work after the walnut arrives**, enter **Usable bench hours** `120`, **Usable booth hours** `44`, then set **Bench before booth** to **Yes**. At 40% down with $9,000 available, the decision is **Yes**.
4. **Find the gap.** Keep the offer. In **Payment terms**, set **Available funds** to `8000` and **Deposit percentage** to `30`. The decision returns to **No**. Compare **Price coverage** with **Job funding**. **Counteroffer** shows how to cover payroll and leaves your entries unchanged.
5. **Test the minimum.** Change **Deposit type** to **Fixed amount**. Leave **Deposit day** at `0`. Try **Deposit amount** `6575.99` (**No**, a cent short), then `6576` (**Yes**).

Which check blocked the profitable order? [See how much the shop needs on payday](#test-a-larger-deposit).

**Keyboard tip.** Use Tab, Shift+Tab and arrow keys. From the offer, Shift+Tab four times reaches usable bench hours. On a narrow screen, use **View decision** or press Tab to leave **Delivery window** before using Page Up. Page Up can change the selected deadline. Recheck the delivery window before reading the decision. **Check payment terms** jumps to the payment section.

## Compare five offers

Start from the original sample with **40% down on day 0** and **$9,000 available**. Reloading restores these terms and discards unsaved edits.

Assume 120 usable bench hours followed by 27 usable booth hours for a three-week delivery or 44 for a four-week delivery. Each time you change the deadline, re-enter the hours and confirm the order. Changing only the price keeps that confirmation.

| Delivery | Client offer | Decision | What matters |
| --- | ---: | --- | --- |
| 3 weeks | $15,000 | **No** | You lose $1,707.20, lack five booth hours and miss delivery by a day. |
| 3 weeks | $19,660 | **No** | The price meets the margin target. You still need five more booth hours and one more day. |
| 4 weeks | $15,000 | **No** | The schedule works. The offer is still below cost. |
| 4 weeks | $19,660 | **Yes** | The shop can cover the $6,712 needed by payday. |
| 4 weeks | Leave blank | **Yes**, projected | Quote **$19,656** to meet the 15% margin floor. The shop needs $6,713.60 by payday. |

## Why three weeks falls short

The finishing booth has 27 free hours and the job needs 32. A **board foot** (bf) is the volume of a board 12 inches square and 1 inch thick. You have 24 of 80 board feet of walnut. The other 56 take 12 days to arrive on supplier credit. Allow 10 more days to build and finish. Day 22 misses a three-week deadline by one day.

Four weeks leave 16 days after arrival. Count only usable hours after the shipment, with 96 hours of bench work finished by day 21 and 32 booth hours afterward by day 28. Schedule edits clear confirmations. Check your bookings and reserve the time yourself.

<details>
<summary>See the declined offer at three weeks and $15,000</summary>

![Three weeks at $15,000. Funding is covered but the booth is five hours short, delivery is one day late and the offer loses $1,707.20.](docs/seeded-no.png)

</details>

<details>
<summary>See the confirmed schedule at four weeks and $19,660</summary>

![Four weeks at $19,660 with 120 usable bench hours followed by 44 booth hours. All checks pass and $9,000 covers the $6,712 advance.](docs/seeded-yes.png)

</details>

## Test a larger deposit

The shop pays $7,536 for new materials on day 1 and $7,040 in wages on day 21. The client’s 30% deposit brings in $5,898. The balance arrives seven days after delivery, on day 35. Until then you need **$14,576 − $5,898 = $8,678**. Count only cash and committed credit left after other obligations.

**Counteroffer** shows a trial. You decide whether to change the entries. At $6,575.99 you need $8,000.01. With $6,576 upfront, you advance exactly $8,000 and collect $13,084 on day 35. The estimated cost stays $16,707.20, including stock you already paid for and overhead at 18% of labour. [Follow every payment and test a late deposit](docs/console-deposit.md).

### Check funding again before lowering the price

Keep the confirmed schedule. Return **Deposit type** to **Percentage**, re-enter `40` and set **Available funds** to `6712`. Try each price. All meet the 15% margin floor. The smaller deposits leave less cash for wages.

| Client offer | Day 0 deposit | Cash needed on day 21 | Decision |
| --- | ---: | ---: | --- |
| $19,660 | $7,864 | $6,712 | Yes |
| $19,655.53 minimum | $7,862.21 | $6,713.79 | No, $1.79 short |
| $19,656 or blank for the projected quote | $7,862.40 | $6,713.60 | No, $1.60 short |

Try $6,713.60 available. The quote passes. The minimum still falls short by $0.19. [See the price and cash checks](tests/cash.browser.ts#L481-L516).

## What needs checking?

- **No** means a known failure. Otherwise missing facts give **Needs review**. Try clearing **Available funds**. A blank means unknown and zero means none. A missing payment day for a bill leaves the timeline incomplete. Use payment dates, even if the invoice arrives earlier.
- **Yes** depends on your inputs. The app cannot reserve stock, verify funds, guarantee delivery or accept the order.
- **Invalid edit.** With both previews on, try `24.0001` in **Walnut on hand**. Your entry stays visible with a 0.001 board foot step error. Restore `24`, then clear **Import lead time**. The field stays blank and asks for whole days. Restore `12`. Each error hides the decision and both previews and disables helper actions until corrected. Recheck dates and usable hours after schedule changes.

## Try the optional helper

Reload the sample. Both previews start off. Everything here runs in the browser. Customer notes stay on the form and clear on reload.

1. Turn on **Preview trade topics**. In **Demo request**, choose **Boxed lunches for 24**. The preview contains only `["food"]`. Choose **Suggest a trade** and cancel. Try again and **Approve once**. The simulation suggests catering. Choose **Keep current estimate** to leave the console open.
2. Turn on **Preview check outcomes**. Choose **Explain checks**, inspect the true or false values and **Approve once**. For example, `marginMet` is false on the original offer. An unknown check has a false known flag and omits its result. No names, amounts, dates or notes enter either preview.
3. Inspect **Local activity** for each approved attempt, its time, purpose, input and result status. Cancellation adds nothing. Reload clears activity and resets both permissions. Each action needs fresh approval.

A topic can reveal the trade. Only fixed examples supply topics. Try **Buffet table** and skip the clarification, or **Plumbing repair** for an unsupported request. Choose the trade yourself if the simulation cannot help. It cannot interpret a real enquiry or contact a client.

## Check a catering order

Choose **Switch to catering** and confirm replacement of the current form. Cancel to keep your edits. Applying a suggestion also requires a separate decision. Catering opens a fresh **60-portion** buffet regardless of the example count.

At $1,000 the buffet costs $834 and earns $166. A fixed $400 deposit and $380 available cover ingredients and payroll. Lower **Service capacity** to `59` for **No**. Check portions, usable kitchen hours after ingredients arrive and preparation before the event. Both trades use the same margin and cash rules.

## Compare completed jobs on this device

- Under **Save on this device**, choose **Save shop settings** or **Save estimate** explicitly. Each estimate keeps its own shop snapshot. Reopen it to see the historical result. Check current stock, usable hours, order of work and funds again before relying on a new decision.
- Choose **Record actual costs** on a saved estimate. Enter the completion date, whether scope changed and the actual cost lines. Save with **Save actual costs**. A blank is missing. Zero is an amount. An overrun is actual cost minus original cost.
- **Recent comparable jobs** needs five qualifying jobs and uses up to ten, most recently completed first. Compare the same trade, template and formula versions with complete costs, unchanged scope, a valid completion date through today and a positive, fully priced original.
- Four qualifying consoles plus a **provisional** original still count as four. If the imported walnut charge was unconfirmed, recording the actual bill later leaves that original uncertain. [Try the fifth job](docs/design.md#which-jobs-count).
- With enough history, **Show planning quote** applies the same margin floor to a separate adjusted cost. The working decision and cash flow stay intact. Check which bills and dates would change. Past costs cannot predict the next job.

After confirming a deletion, stay on the page until it finishes. For an individual deletion, wait for **Deleted on this device**. Deleting an estimate removes its row and linked actual costs. Deleting settings removes the settings row but leaves snapshots in saved estimates. **Delete actual costs** keeps the estimate and restores **Record actual costs**.

**Clear all saved data** removes all saved settings, estimates and actual costs. Wait for **Saved data cleared** and check that both lists are empty. If a deletion is interrupted, check both lists even if you see no warning. Retry only if the data you meant to delete is still there.

Anyone using the same browser profile can see saved figures. Scripts on the same origin can reach storage even at different URL paths. Use fictional data on an isolated origin. Keep the same profile, scheme, host and port to reopen saves. Clearing browser data can erase them. There is no sync or backup. If storage fails, continue without saving. Saves exclude customer notes, demo selections, permissions and helper history.

## Run the app and checks

Install Node.js 24. In the project folder run

```sh
npm ci
npm run dev
```

Open the local address printed in the terminal. [Try the negotiation](#try-the-negotiation). Once loaded, the estimate works offline. Stop the server with Ctrl+C before running the checks.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

`npm run build` checks types and writes static files to `dist/` with relative asset paths. Keep `dist/THIRD-PARTY-NOTICES.txt` with the distributed files.

Install Chromium once or skip the install step and set `BROWSER_EXECUTABLE` to an existing Chromium executable. The browser tests use local port 3000. See the [design and calculations](docs/design.md) for the rules, counterexamples and tests.

## Project use

This portfolio project has no open-source license. Third-party dependencies retain their own licenses.
