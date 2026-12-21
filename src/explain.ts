import type { checkOutcomes } from './disclosure'

export type Outcomes = ReturnType<typeof checkOutcomes>

export function explainChecks(results: Outcomes) {
  const failures: string[] = []
  const questions: string[] = []

  function check(passed: boolean | null, failure: string, question: string) {
    if (passed === null) questions.push(question)
    else if (!passed) failures.push(failure)
  }

  if ('portionsKnown' in results) {
    check(results.portionsKnown ? results.portionsFit : null,
      'Service capacity falls short.', 'Check service capacity.')
    check(results.kitchenKnown ? results.kitchenFits : null,
      'Kitchen time falls short.', 'Confirm usable kitchen hours after ingredients arrive.')
  } else {
    check(results.benchKnown ? results.benchFits : null,
      'Bench time falls short.', 'Confirm usable bench hours.')
    check(results.boothKnown ? results.boothFits : null,
      'Booth work does not fit the schedule.', 'Check booth availability and, if needed, the order of work.')
  }
  check(results.timingKnown ? results.timingFits : null,
    'The work cannot finish in time.', 'Verify material timing.')
  check(results.marginKnown ? results.marginMet : null,
    'The price misses the required margin.', 'Check costs before relying on the margin.')
  check(results.fundingKnown ? results.fundingCovered : null,
    'Available funds fall short.', 'Verify payment dates and available funds.')

  return [...failures, ...questions].join(' ') || 'All checks pass under the current assumptions.'
}
