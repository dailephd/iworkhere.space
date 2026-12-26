export interface ContainerSmokeArgs {
    privateCandidate: boolean;
    workerArg?: string;
}

export function parseContainerSmokeArgs(args: readonly string[]): ContainerSmokeArgs {
    const result: ContainerSmokeArgs = { privateCandidate: false };
    for (const arg of args) {
        if (arg === "--private-candidate" && !result.privateCandidate) {
            result.privateCandidate = true;
        } else if (/^--workers=[1-4]$/.test(arg) && arg.length === "--workers=1".length && result.workerArg === undefined) {
            result.workerArg = arg;
        } else {
            throw new Error("Expected at most one --private-candidate and one --workers=1 through --workers=4.");
        }
    }
    return result;
}
