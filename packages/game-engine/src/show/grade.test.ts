import { describe, expect, it } from 'vitest';
import { gradePoints, roundGrade, type GradeInput } from './grade.js';

const quiet: GradeInput = { perfectDodges: 0, hitsTaken: 0, codeStolen: 0, codeRecovered: 0, essence: 0 };
const grade = (over: Partial<GradeInput>) => roundGrade({ ...quiet, ...over });

describe('roundGrade', () => {
  it('gives B to a round with no input, no hits and no theft', () => {
    expect(gradePoints(quiet)).toBe(4);
    expect(roundGrade(quiet)).toBe('B');
  });

  it('gives S to four perfect dodges, full recovery and no hits', () => {
    expect(grade({ perfectDodges: 4, codeStolen: 30, codeRecovered: 30 })).toBe('S');
  });

  it('puts S at 7 points', () => {
    expect(gradePoints({ ...quiet, perfectDodges: 3 })).toBe(7);
    expect(grade({ perfectDodges: 3 })).toBe('S');
    expect(grade({ perfectDodges: 3, hitsTaken: 1 })).toBe('A');
  });

  it('puts A at 5 points', () => {
    expect(grade({ perfectDodges: 1 })).toBe('A');
    expect(grade({ perfectDodges: 1, hitsTaken: 1 })).toBe('B');
  });

  it('puts B at 3 points, otherwise C', () => {
    expect(gradePoints({ ...quiet, codeStolen: 10, essence: 30 })).toBe(3);
    expect(grade({ codeStolen: 10, essence: 30 })).toBe('B');
    expect(grade({ codeStolen: 10, essence: 29 })).toBe('C');
    expect(grade({ hitsTaken: 12, codeStolen: 10, codeRecovered: 0 })).toBe('C');
  });

  it('caps each part', () => {
    expect(gradePoints({ perfectDodges: 20, hitsTaken: 40, codeStolen: 10, codeRecovered: 5, essence: 300 })).toBe(4 + 1 + 0 + 1);
  });
});
