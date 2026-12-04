import type { RoundGrade } from '../show-types.js';

/** What a round grade is made of. All local play quality; none of it is Code. */
export interface GradeInput {
  perfectDodges: number;
  hitsTaken: number;
  codeStolen: number;
  codeRecovered: number;
  essence: number;
}

/** Up to 4 for perfect dodges, 2 for recovering stolen Code, 2 for staying unhit and 1 for essence. */
export function gradePoints(input: GradeInput): number {
  const dodges = Math.min(4, input.perfectDodges);
  const recovery = input.codeStolen > 0 ? (2 * input.codeRecovered) / input.codeStolen : 2;
  const unhit = Math.max(0, 2 - 0.25 * input.hitsTaken);
  const essence = Math.min(1, input.essence / 30);
  return dodges + recovery + unhit + essence;
}

/** S at 7 points or more, A at 5, B at 3, otherwise C. */
export function roundGrade(input: GradeInput): RoundGrade {
  const points = gradePoints(input);
  if (points >= 7) return 'S';
  if (points >= 5) return 'A';
  if (points >= 3) return 'B';
  return 'C';
}
