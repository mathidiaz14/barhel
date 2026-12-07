export interface SnapshotMeta {
    id: string;
    sessionId: string;
    timestamp: string;
    prompt: string;
    hasPatch: boolean;
    filesChanged: string[];
}
export declare class SnapshotManager {
    private static getSnapshotsDir;
    static takeSnapshot(workdir: string, sessionId: string, prompt?: string): Promise<SnapshotMeta | null>;
    static listSnapshots(workdir: string, sessionId?: string): SnapshotMeta[];
    static getSnapshotDiff(workdir: string, snapId: string): string | null;
    static restoreById(workdir: string, snapId: string): boolean;
    static restoreSnapshot(workdir: string, sessionId: string): boolean;
}
