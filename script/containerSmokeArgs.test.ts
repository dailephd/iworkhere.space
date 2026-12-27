import { expect, it } from "vitest";
import { parseContainerSmokeArgs } from "./containerSmokeArgs";

it("defaults to production validation", () => {
    expect(parseContainerSmokeArgs([])).toEqual({ privateCandidate: false });
});

it("accepts the CI private candidate command without a worker override", () => {
    expect(parseContainerSmokeArgs(["--private-candidate"])).toEqual({ privateCandidate: true });
});

it.each(["--workers=1", "--workers=2", "--workers=3", "--workers=4"])("accepts %s in either mode", workerArg => {
    expect(parseContainerSmokeArgs([workerArg])).toEqual({ privateCandidate: false, workerArg });
    expect(parseContainerSmokeArgs(["--private-candidate", workerArg])).toEqual({ privateCandidate: true, workerArg });
    expect(parseContainerSmokeArgs([workerArg, "--private-candidate"])).toEqual({ privateCandidate: true, workerArg });
});

it.each([
    { args: ["--unknown"] },
    { args: ["--private-candidate=true"] },
    { args: ["--private-candidate", "--private-candidate"] },
    { args: ["--workers=1", "--workers=2"] },
    { args: ["--workers", "1"] },
    { args: ["--workers=0"] },
    { args: ["--workers=5"] },
    { args: ["--workers=01"] },
    { args: ["--workers=1\n"] },
])("rejects malformed or repeated arguments $args", ({ args }) => {
    expect(() => parseContainerSmokeArgs(args)).toThrow("Expected at most one");
});
