export interface VerifyRuleResult {
    ruleName: string;
    category: 'SCHEMA' | 'FOREIGN_KEY' | 'DATA_INTEGRITY' | 'BUSINESS_LOGIC';
    passed: boolean;
    details: string;
}
export declare function runVerificationChecks(): Promise<{
    allPassed: boolean;
    results: VerifyRuleResult[];
}>;
