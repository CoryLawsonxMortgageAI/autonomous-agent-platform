import { z } from 'zod';

// Mortgage validation schemas
export const MortgageDataSchema = z.object({
  loanAmount: z.number().positive('Loan amount must be positive'),
  propertyValue: z.number().positive('Property value must be positive'),
  downPayment: z.number().nonnegative('Down payment cannot be negative'),
  creditScore: z.number().int().min(300).max(850),
  monthlyIncome: z.number().positive('Monthly income must be positive'),
  monthlyDebts: z.number().nonnegative('Monthly debts cannot be negative'),
  employmentStatus: z.enum(['employed', 'self-employed', 'retired', 'unemployed']),
  employmentYears: z.number().nonnegative('Employment years cannot be negative'),
  loanTerm: z.number().int().positive('Loan term must be positive'),
  interestRate: z.number().positive('Interest rate must be positive'),
});

export const IncomeDataSchema = z.object({
  monthlyIncome: z.number().positive(),
  bonusIncome: z.number().nonnegative().optional().default(0),
  otherIncome: z.number().nonnegative().optional().default(0),
  employmentYears: z.number().nonnegative(),
  employmentStatus: z.enum(['employed', 'self-employed', 'retired', 'unemployed']),
  verification: z.enum(['pay_stubs', 'tax_returns', 'bank_statements', 'unverified']).optional().default('unverified'),
});

export type MortgageData = z.infer<typeof MortgageDataSchema>;
export type IncomeData = z.infer<typeof IncomeDataSchema>;

// Validation result types
export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  details?: Record<string, any>;
}

export interface FraudIndicator {
  type: string;
  severity: 'low' | 'medium' | 'high';
  description: string;
}

// Mortgage Validator class
export class MortgageValidator {
  // Compliance thresholds
  private static readonly MAX_LTV = 1.2; // 120% loan-to-value
  private static readonly MAX_DTI = 0.5; // 50% debt-to-income
  private static readonly DTI_WARNING = 0.43; // 43% warning threshold
  private static readonly MIN_DOWN_PAYMENT_RATIO = 0.03; // 3% minimum down payment
  private static readonly DOWN_PAYMENT_WARNING = 0.03; // Warn below 3%
  private static readonly MIN_CREDIT_SCORE = 620;
  private static readonly MIN_EMPLOYMENT_MONTHS = 2;

  /**
   * Validate complete mortgage data against compliance requirements
   */
  static validateMortgageData(data: unknown): ValidationResult {
    const result: ValidationResult = {
      isValid: true,
      errors: [],
      warnings: [],
      details: {},
    };

    try {
      const validatedData = MortgageDataSchema.parse(data);
      result.details = validatedData;

      // Validate LTV ratio
      const ltv = validatedData.loanAmount / validatedData.propertyValue;
      if (ltv > this.MAX_LTV) {
        result.errors.push(
          `LTV ratio ${(ltv * 100).toFixed(2)}% exceeds maximum of ${(this.MAX_LTV * 100).toFixed(0)}%`
        );
        result.isValid = false;
      }
      result.details.ltv = ltv;

      // Validate DTI ratio
      const monthlyPayment = this.calculateMonthlyPayment(
        validatedData.loanAmount,
        validatedData.interestRate,
        validatedData.loanTerm
      );
      const totalMonthlyDebts = validatedData.monthlyDebts + monthlyPayment;
      const dti = totalMonthlyDebts / validatedData.monthlyIncome;

      if (dti > this.MAX_DTI) {
        result.errors.push(
          `DTI ratio ${(dti * 100).toFixed(2)}% exceeds maximum of ${(this.MAX_DTI * 100).toFixed(0)}%`
        );
        result.isValid = false;
      } else if (dti > this.DTI_WARNING) {
        result.warnings.push(
          `DTI ratio ${(dti * 100).toFixed(2)}% exceeds warning threshold of ${(this.DTI_WARNING * 100).toFixed(0)}%`
        );
      }
      result.details.dti = dti;

      // Validate credit score
      if (validatedData.creditScore < this.MIN_CREDIT_SCORE) {
        result.errors.push(
          `Credit score ${validatedData.creditScore} is below minimum required ${this.MIN_CREDIT_SCORE}`
        );
        result.isValid = false;
      }

      // Validate down payment
      const downPaymentRatio = validatedData.downPayment / validatedData.propertyValue;
      if (downPaymentRatio < this.DOWN_PAYMENT_WARNING) {
        result.warnings.push(
          `Down payment ${(downPaymentRatio * 100).toFixed(2)}% is below recommended ${(this.DOWN_PAYMENT_WARNING * 100).toFixed(0)}%`
        );
      }
      result.details.downPaymentRatio = downPaymentRatio;
    } catch (error) {
      if (error instanceof z.ZodError) {
        result.isValid = false;
        result.errors = error.errors.map((e) => `${e.path.join('.')}: ${e.message}`);
      } else {
        result.isValid = false;
        result.errors = ['Invalid mortgage data format'];
      }
    }

    return result;
  }

  /**
   * Validate and calculate income for mortgage qualification
   */
  static validateIncome(data: unknown): ValidationResult {
    const result: ValidationResult = {
      isValid: true,
      errors: [],
      warnings: [],
      details: {},
    };

    try {
      const validatedData = IncomeDataSchema.parse(data);
      result.details = validatedData;

      // Calculate annual income
      const totalMonthlyIncome = validatedData.monthlyIncome +
        (validatedData.bonusIncome || 0) +
        (validatedData.otherIncome || 0);
      const annualIncome = totalMonthlyIncome * 12;

      // Validate employment status and history
      if (validatedData.employmentStatus === 'employed' || validatedData.employmentStatus === 'self-employed') {
        const employmentMonths = validatedData.employmentYears * 12;
        if (employmentMonths < this.MIN_EMPLOYMENT_MONTHS) {
          result.errors.push(
            `Employment history of ${validatedData.employmentYears} years is less than required ${this.MIN_EMPLOYMENT_MONTHS / 12} years`
          );
          result.isValid = false;
        }
      }

      // Validate income verification
      if (validatedData.verification === 'unverified') {
        result.warnings.push('Income is not verified - manual review required');
      }

      result.details.totalMonthlyIncome = totalMonthlyIncome;
      result.details.annualIncome = annualIncome;
      result.details.verificationStatus = validatedData.verification;
    } catch (error) {
      if (error instanceof z.ZodError) {
        result.isValid = false;
        result.errors = error.errors.map((e) => `${e.path.join('.')}: ${e.message}`);
      } else {
        result.isValid = false;
        result.errors = ['Invalid income data format'];
      }
    }

    return result;
  }

  /**
   * Detect potential fraud indicators in mortgage application
   */
  static detectFraud(data: unknown): FraudIndicator[] {
    const indicators: FraudIndicator[] = [];

    try {
      const mortgageData = MortgageDataSchema.parse(data);

      // Low credit score with minimal down payment
      if (mortgageData.creditScore < 620 && mortgageData.downPayment / mortgageData.propertyValue < 0.05) {
        indicators.push({
          type: 'credit_down_payment_mismatch',
          severity: 'high',
          description: 'Low credit score combined with minimal down payment - high fraud risk',
        });
      }

      // Income insufficient for loan amount
      const monthlyPayment = this.calculateMonthlyPayment(
        mortgageData.loanAmount,
        mortgageData.interestRate,
        mortgageData.loanTerm
      );
      const totalMonthlyDebts = mortgageData.monthlyDebts + monthlyPayment;

      if (totalMonthlyDebts > mortgageData.monthlyIncome * 0.5) {
        indicators.push({
          type: 'income_insufficient',
          severity: 'high',
          description: 'Monthly debt payments exceed 50% of income - applicant cannot afford loan',
        });
      }

      // Inconsistent property value and down payment
      const downPaymentRatio = mortgageData.downPayment / mortgageData.propertyValue;
      if (downPaymentRatio === 0 && mortgageData.loanAmount === mortgageData.propertyValue) {
        indicators.push({
          type: 'zero_down_full_value',
          severity: 'medium',
          description: 'Zero down payment with loan equal to property value - unusual pattern',
        });
      }

      // Extremely high loan-to-value ratio
      const ltv = mortgageData.loanAmount / mortgageData.propertyValue;
      if (ltv > 1.15) {
        indicators.push({
          type: 'high_ltv',
          severity: 'medium',
          description: `LTV ratio of ${(ltv * 100).toFixed(2)}% is unusually high`,
        });
      }

      // Recent employment with large loan request
      if (mortgageData.employmentYears < 1 && mortgageData.loanAmount > mortgageData.monthlyIncome * 200) {
        indicators.push({
          type: 'new_employment_large_loan',
          severity: 'medium',
          description: 'Recent employment history with disproportionately large loan request',
        });
      }

      // Self-employed with inconsistent income
      if (mortgageData.employmentStatus === 'self-employed' && mortgageData.employmentYears < 2) {
        indicators.push({
          type: 'new_self_employment',
          severity: 'low',
          description: 'Self-employment period less than 2 years - may require additional verification',
        });
      }
    } catch (error) {
      // Unable to parse data - skip fraud detection
    }

    return indicators;
  }

  /**
   * Calculate monthly mortgage payment
   */
  private static calculateMonthlyPayment(
    principal: number,
    annualRate: number,
    loanTermMonths: number
  ): number {
    if (loanTermMonths === 0) return 0;

    const monthlyRate = annualRate / 100 / 12;
    if (monthlyRate === 0) {
      return principal / loanTermMonths;
    }

    const numerator = monthlyRate * Math.pow(1 + monthlyRate, loanTermMonths);
    const denominator = Math.pow(1 + monthlyRate, loanTermMonths) - 1;
    return (principal * numerator) / denominator;
  }
}
