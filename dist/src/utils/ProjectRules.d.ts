export interface ProjectRulesInfo {
    filePath: string;
    fileName: string;
    content: string;
    truncated: boolean;
}
export declare class ProjectRules {
    static findRulesFile(workdir: string): string | null;
    static loadRules(workdir: string, maxChars?: number): ProjectRulesInfo | null;
    static getContextBlock(workdir: string, maxChars?: number): string;
    static initTemplate(workdir: string): {
        filePath: string;
        created: boolean;
    };
}
