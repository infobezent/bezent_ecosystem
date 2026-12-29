/**
 * Everyday meanings of the HR terms people meet in BEZENT, for "what does LOP
 * mean?". General explanations only: no company rule, amount, rate or legal
 * limit belongs here, because those differ by company and change over time.
 */
export interface AiGlossaryTerm {
  /** Lower-case names of the term, as they look after punctuation is removed. */
  names: readonly string[];
  meaning: string;
}

export const AI_GLOSSARY: readonly AiGlossaryTerm[] = [
  {
    names: ['lop', 'loss of pay', 'lwp', 'leave without pay'],
    meaning:
      'LOP (loss of pay) is time off that is not covered by paid leave, so salary is reduced for those days.',
  },
  {
    names: ['comp off', 'compoff'],
    meaning:
      'Comp-off (compensatory off) is a day off you earn for working on a holiday or a weekly off.',
  },
  {
    names: ['regularization', 'regularisation', 'attendance regularization'],
    meaning:
      'Regularization is a request to correct your attendance, for example when a check-in or check-out was missed. Someone approves it before the record changes.',
  },
  {
    names: ['on duty', 'od'],
    meaning:
      'On duty (OD) means you were working away from your usual place, such as a client visit, so the day is not counted as an absence.',
  },
  {
    names: ['week off', 'weekly off'],
    meaning: 'A weekly off is a regular non-working day in your work schedule.',
  },
  {
    names: ['accrual', 'leave accrual'],
    meaning:
      'Leave accrual means your leave is added to your balance bit by bit over the year instead of all at once.',
  },
  {
    names: ['carry forward', 'leave carry forward'],
    meaning: 'Carry forward means unused leave moves into the next leave year.',
  },
  {
    names: ['leave encashment', 'encashment'],
    meaning: 'Leave encashment means being paid for unused leave instead of taking it.',
  },
  {
    names: ['probation', 'probation period'],
    meaning:
      'Probation is the first period of a new job, when both sides check that the role is a good fit before the employee is confirmed.',
  },
  {
    names: ['notice period'],
    meaning:
      'A notice period is the time an employee keeps working between resigning and the last working day.',
  },
  {
    names: ['ctc', 'cost to company'],
    meaning:
      'CTC (cost to company) is the total yearly amount an employer spends on an employee, including parts that are not paid out in the monthly salary.',
  },
  {
    names: ['gross salary', 'gross pay'],
    meaning: 'Gross salary is your pay before deductions such as tax are taken out.',
  },
  {
    names: ['net salary', 'net pay', 'take home', 'take home salary'],
    meaning: 'Net salary, or take-home pay, is what reaches you after all deductions.',
  },
];
