# Why one cent changes the decision

Take the [confirmed four-week console](../README.md#try-the-negotiation) at $19,660. The shop has $8,000 available. Which deposit covers payroll?

## Follow the money

Day 0 is acceptance. The shop pays $2,688 for walnut and $4,848 for other materials on day 1. Wages cost $7,040 on day 21. The customer pays the balance seven days after delivery.

| Day | Event | Running balance with 30% down | Running balance with $6,576 down |
| --- | --- | ---: | ---: |
| 0 | Receive deposit | $5,898 | $6,576 |
| 1 | Pay both suppliers | −$1,638 | −$960 |
| 21 | Pay wages | **−$8,678** | **−$8,000** |
| 35 | Collect $13,762 or $13,084 | $5,084 | $5,084 |

The bills through payroll total $14,576. Subtract $8,000 to find the smallest day 0 deposit, **$6,576**. At $6,575.99 the shop must advance $8,000.01. Either deposit leaves $5,084 in cash before accounting for $864 in previously purchased stock and $1,267.20 in allocated overhead. Estimated profit is $2,952.80 either way.

## What if the deposit arrives later?

Keep the price and confirmed schedule. Set **Available funds** to `7000` and **Deposit day** to `1`. The $7,536 supplier bills clear before the deposit that day. Even the entire price paid on day 1 would arrive too late. Return the deposit to day 0. A fixed $7,576 now covers payroll and leaves $12,084 due on day 35.

## Trace the result

- The [payment rules](design.md#cash-and-negotiation) explain event order. [Running balances](../src/funding.ts#L5-L20) track the lowest balance after each event.
- The [counteroffer](../src/negotiation.ts#L24-L68) checks earlier and later deficits, the price cap and the new balance due. It reruns the decision before showing a proposal.
- The [one-cent test](../src/negotiation.test.ts#L21-L39) checks both examples. The [browser check](../tests/cash.browser.ts#L43-L67) verifies the $678 shortfall, the smaller final receipt and unchanged profit. [Try the deposit yourself](../README.md#test-a-larger-deposit).
