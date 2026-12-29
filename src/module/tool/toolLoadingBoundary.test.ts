import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

/*
 * Permanent architecture guard for DEF-03. Catalog metadata and every route or script that is not the tool route
 * may not reach a tool implementation or the component resolver, directly or through other modules. Only type-only
 * imports are exempt because they are erased at build time.
 */

const root = path.resolve(__dirname, "../../..")
const RESOLVER = "src/module/tool/componentRegistry.client.tsx"
const IMPLEMENTATION = /^src\/module\/tool\/[a-z]+\/[A-Za-z0-9]+Tool\.tsx$/
const TOOL_ROUTE = "src/app/tool/[slug]/page.tsx"

type SourceMap = Map<string, string>

function importTarget(source: string): string[] {
    const withoutComment = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
    const target: string[] = []
    for (const match of withoutComment.matchAll(/(?:^|\n)\s*(import|export)\s+(type\s+)?([^"'`;]*?)\s*from\s*["']([^"']+)["']/g)) {
        if (!match[2]) target.push(match[4])
    }
    for (const match of withoutComment.matchAll(/(?:^|\n)\s*import\s*["']([^"']+)["']/g)) target.push(match[1])
    for (const match of withoutComment.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) target.push(match[1])
    return target
}

function resolveTarget(from: string, specifier: string, known: SourceMap): string | undefined {
    let base: string
    if (specifier.startsWith("@/")) base = "src/" + specifier.slice(2)
    else if (specifier.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier))
    else return undefined
    return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find(candidate => known.has(candidate))
}

/** Returns "entry -> ... -> forbidden file" chains for every entry that reaches a tool implementation or the resolver. */
export function findLoadingViolation(known: SourceMap, entry: string[]): string[] {
    const violation: string[] = []
    for (const start of entry) {
        const parent = new Map<string, string>()
        const queue = [start]
        const seen = new Set([start])
        while (queue.length > 0) {
            const file = queue.shift()!
            for (const specifier of importTarget(known.get(file) ?? "")) {
                const next = resolveTarget(file, specifier, known)
                if (!next || seen.has(next)) continue
                seen.add(next)
                parent.set(next, file)
                if (next === RESOLVER || IMPLEMENTATION.test(next)) {
                    const chain = [next]
                    for (let step = parent.get(next); step; step = parent.get(step)) chain.unshift(step)
                    violation.push(chain.join(" -> "))
                } else queue.push(next)
            }
        }
    }
    return violation
}

/** Imports that reach into a tool implementation directory, including pure domain modules that are not *Tool.tsx. */
function findImplementationDirectoryImport(source: string): string[] {
    return importTarget(source).filter(one => /\/(math|text|time|image|document|media|developer|everyday|converter)\//.test(one))
}

function collect(directory: string, into: SourceMap): void {
    for (const name of readdirSync(path.join(root, directory))) {
        const relative = `${directory}/${name}`
        const stats = statSync(path.join(root, relative))
        if (stats.isDirectory()) collect(relative, into)
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) into.set(relative, readFileSync(path.join(root, relative), "utf8"))
    }
}

function repositorySource(): SourceMap {
    const known: SourceMap = new Map()
    collect("src", known)
    collect("script", known)
    return known
}

function metadataOnlyEntry(known: SourceMap): string[] {
    const route = [...known.keys()].filter(file => file.startsWith("src/app/") && /\/(page|layout|route|sitemap|robots|manifest|not-found|error|loading)\.(ts|tsx)$|^src\/app\/(sitemap|robots|manifest)\.ts$/.test(file) && file !== TOOL_ROUTE)
    const script = [...known.keys()].filter(file => file.startsWith("script/"))
    const catalog = ["registry", "metadata", "type", "category", "guide", "valueExamples"].map(name => `src/module/tool/${name}.ts`)
    return [...route, ...script, ...catalog].filter(file => known.has(file))
}

describe("tool loading boundary", () => {
    const known = repositorySource()

    it("finds the expected entries and tool implementations", () => {
        const entry = metadataOnlyEntry(known)
        expect(entry).toEqual(expect.arrayContaining(["src/app/page.tsx", "src/app/layout.tsx", "src/app/sitemap.ts", "src/module/tool/registry.ts", "src/module/tool/metadata.ts", "script/reportingIdentity.ts"]))
        expect(entry).not.toContain(TOOL_ROUTE)
        const converterMode = [
            "src/module/tool/image/ImageAnimationConverterTool.tsx",
            "src/module/tool/image/ImageMultipageConverterTool.tsx",
        ]
        const implementation = [...known.keys()].filter(file => IMPLEMENTATION.test(file))
        expect(implementation).toEqual(expect.arrayContaining(converterMode))
        expect(implementation.filter(file => !converterMode.includes(file))).toHaveLength(45)
        for (const mode of converterMode) {
            const importer = [...known.entries()].filter(([file, source]) =>
                importTarget(source).some(specifier => resolveTarget(file, specifier, known) === mode))
            expect(importer.map(([file]) => file)).toEqual(["src/module/tool/image/ImageConverterTool.tsx"])
        }
        expect(known.has("src/module/tool/converter/PressureConverterTool.tsx")).toBe(true)
        expect(known.has("src/module/tool/converter/EnergyConverterTool.tsx")).toBe(true)
        expect(known.has("src/module/tool/converter/PowerConverterTool.tsx")).toBe(true)
        expect(known.has("src/module/tool/converter/FuelEconomyConverterTool.tsx")).toBe(true)
        expect(known.has("src/module/tool/converter/AngleConverterTool.tsx")).toBe(true)
    })

    it("reaches the Pressure Converter only through its literal lazy binding", () => {
        const PRESSURE = ["src/module/tool/converter/PressureConverterTool.tsx", "src/module/tool/converter/pressureConverter.ts"]
        const importer = [...known.entries()].flatMap(([file, source]) => importTarget(source)
            .filter(specifier => PRESSURE.includes(resolveTarget(file, specifier, known) ?? ""))
            .map(specifier => `${file} -> ${specifier}`))
        expect(importer.sort()).toEqual([
            "src/module/tool/componentRegistry.client.tsx -> ./converter/PressureConverterTool",
            "src/module/tool/converter/PressureConverterTool.tsx -> ./pressureConverter",
        ])
        // The resolver's only reference is the dynamic import, never a static one.
        expect(known.get(RESOLVER)!).toContain('dynamic(() => import("./converter/PressureConverterTool").then(module => module.PressureConverterTool))')
        expect(known.get(RESOLVER)!).not.toMatch(/^\s*import\s[^(]*PressureConverter/m)
        // The pure domain module imports only the shared converter arithmetic, never another converter.
        expect(importTarget(known.get(PRESSURE[1])!)).toEqual(["./converterArithmetic"])
    })

    it("reaches the Energy Converter only through its literal lazy binding", () => {
        const ENERGY = ["src/module/tool/converter/EnergyConverterTool.tsx", "src/module/tool/converter/energyConverter.ts"]
        const importer = [...known.entries()].flatMap(([file, source]) => importTarget(source)
            .filter(specifier => ENERGY.includes(resolveTarget(file, specifier, known) ?? ""))
            .map(specifier => `${file} -> ${specifier}`))
        expect(importer.sort()).toEqual([
            "src/module/tool/componentRegistry.client.tsx -> ./converter/EnergyConverterTool",
            "src/module/tool/converter/EnergyConverterTool.tsx -> ./energyConverter",
        ])
        // The resolver's only reference is the dynamic import, never a static one.
        expect(known.get(RESOLVER)!).toContain('dynamic(() => import("./converter/EnergyConverterTool").then(module => module.EnergyConverterTool))')
        expect(known.get(RESOLVER)!).not.toMatch(/^\s*import\s[^(]*EnergyConverter/m)
        // The pure domain module imports only the shared converter arithmetic, never another converter.
        expect(importTarget(known.get(ENERGY[1])!)).toEqual(["./converterArithmetic"])
    })

    it("reaches the Power Converter only through its literal lazy binding", () => {
        const POWER = ["src/module/tool/converter/PowerConverterTool.tsx", "src/module/tool/converter/powerConverter.ts"]
        const importer = [...known.entries()].flatMap(([file, source]) => importTarget(source)
            .filter(specifier => POWER.includes(resolveTarget(file, specifier, known) ?? ""))
            .map(specifier => `${file} -> ${specifier}`))
        expect(importer.sort()).toEqual([
            "src/module/tool/componentRegistry.client.tsx -> ./converter/PowerConverterTool",
            "src/module/tool/converter/PowerConverterTool.tsx -> ./powerConverter",
        ])
        // The resolver's only reference is the dynamic import, never a static one.
        expect(known.get(RESOLVER)!).toContain('dynamic(() => import("./converter/PowerConverterTool").then(module => module.PowerConverterTool))')
        expect(known.get(RESOLVER)!).not.toMatch(/^\s*import\s[^(]*PowerConverter/m)
        // The pure domain module imports only the shared converter arithmetic, never another converter.
        expect(importTarget(known.get(POWER[1])!)).toEqual(["./converterArithmetic"])
    })

    it("reaches the Fuel Economy Converter only through its literal lazy binding", () => {
        const FUEL_ECONOMY = ["src/module/tool/converter/FuelEconomyConverterTool.tsx", "src/module/tool/converter/fuelEconomyConverter.ts"]
        const importer = [...known.entries()].flatMap(([file, source]) => importTarget(source)
            .filter(specifier => FUEL_ECONOMY.includes(resolveTarget(file, specifier, known) ?? ""))
            .map(specifier => `${file} -> ${specifier}`))
        expect(importer.sort()).toEqual([
            "src/module/tool/componentRegistry.client.tsx -> ./converter/FuelEconomyConverterTool",
            "src/module/tool/converter/FuelEconomyConverterTool.tsx -> ./fuelEconomyConverter",
        ])
        // The resolver's only reference is the dynamic import, never a static one.
        expect(known.get(RESOLVER)!).toContain('dynamic(() => import("./converter/FuelEconomyConverterTool").then(module => module.FuelEconomyConverterTool))')
        expect(known.get(RESOLVER)!).not.toMatch(/^\s*import\s[^(]*FuelEconomyConverter/m)
        // The pure domain module imports only the shared converter arithmetic, never the Volume or Speed converter.
        expect(importTarget(known.get(FUEL_ECONOMY[1])!)).toEqual(["./converterArithmetic"])
    })

    it("reaches the Angle Converter only through its literal lazy binding", () => {
        const ANGLE = ["src/module/tool/converter/AngleConverterTool.tsx", "src/module/tool/converter/angleConverter.ts"]
        const importer = [...known.entries()].flatMap(([file, source]) => importTarget(source)
            .filter(specifier => ANGLE.includes(resolveTarget(file, specifier, known) ?? ""))
            .map(specifier => `${file} -> ${specifier}`))
        expect(importer.sort()).toEqual([
            "src/module/tool/componentRegistry.client.tsx -> ./converter/AngleConverterTool",
            "src/module/tool/converter/AngleConverterTool.tsx -> ./angleConverter",
        ])
        // The resolver's only reference is the dynamic import, never a static one.
        expect(known.get(RESOLVER)!).toContain('dynamic(() => import("./converter/AngleConverterTool").then(module => module.AngleConverterTool))')
        expect(known.get(RESOLVER)!).not.toMatch(/^\s*import\s[^(]*AngleConverter/m)
        // The pure domain module imports only the shared converter arithmetic; its test-visible helpers reach no other module.
        expect(importTarget(known.get(ANGLE[1])!)).toEqual(["./converterArithmetic"])
    })

    it("keeps tool implementations and the resolver out of every metadata-only consumer", () => {
        expect(findLoadingViolation(known, metadataOnlyEntry(known))).toEqual([])
    })

    it("lets the tool route alone reach the resolver", () => {
        const chain = findLoadingViolation(known, [TOOL_ROUTE])
        expect(chain.length).toBeGreaterThan(0)
        for (const one of chain) expect(one.endsWith(RESOLVER)).toBe(true)
        expect(chain.every(one => one.includes("src/component/tool/ToolClientFrame.tsx"))).toBe(true)
    })

    it("keeps the registry from importing the resolver in any form", () => {
        const specifier = importTarget(known.get("src/module/tool/registry.ts")!)
        expect(specifier.filter(one => /componentRegistry/.test(one))).toEqual([])
        expect(findImplementationDirectoryImport(known.get("src/module/tool/registry.ts")!)).toEqual([])
    })
})

describe("tool loading boundary negative controls", () => {
    const base: SourceMap = new Map([
        ["src/module/tool/registry.ts", 'import type { ToolDefinition } from "./type"\nexport const list: ToolDefinition[] = []'],
        ["src/module/tool/type.ts", "export type ToolDefinition = object"],
        ["src/module/tool/metadata.ts", 'import { list } from "./registry"\nexport const all = list'],
        ["src/module/tool/math/CalculatorTool.tsx", "export function CalculatorTool() { return null }"],
        [RESOLVER, 'import dynamic from "next/dynamic"\nexport const bound = dynamic(() => import("./math/CalculatorTool"))'],
        ["src/app/page.tsx", 'import { all } from "@/module/tool/metadata"\nexport default all'],
    ])

    it("passes a clean graph", () => {
        expect(findLoadingViolation(base, ["src/app/page.tsx", "src/module/tool/registry.ts"])).toEqual([])
    })

    it("flags metadata that imports a tool implementation", () => {
        const next = new Map(base).set("src/module/tool/registry.ts", 'import { CalculatorTool } from "./math/CalculatorTool"\nexport const list = [CalculatorTool]')
        expect(findLoadingViolation(next, ["src/app/page.tsx"])).toEqual([
            "src/app/page.tsx -> src/module/tool/metadata.ts -> src/module/tool/registry.ts -> src/module/tool/math/CalculatorTool.tsx",
        ])
    })

    it("flags the registry importing the resolver, including a dynamic import", () => {
        const next = new Map(base).set("src/module/tool/registry.ts", 'const lazy = () => import("./componentRegistry.client")\nexport const list = [lazy]')
        expect(findLoadingViolation(next, ["src/module/tool/registry.ts"])).toEqual(["src/module/tool/registry.ts -> src/module/tool/componentRegistry.client.tsx"])
    })

    it("flags a script or page that reaches the resolver through a shared module", () => {
        const next = new Map(base)
            .set("src/component/Shared.tsx", 'import { bound } from "@/module/tool/componentRegistry.client"\nexport const shared = bound')
            .set("src/app/page.tsx", 'import { shared } from "@/component/Shared"\nexport default shared')
        expect(findLoadingViolation(next, ["src/app/page.tsx"])).toHaveLength(1)
    })

    it.each([
        ["a converter component", "./converter/TemperatureConverterTool"],
        ["a converter domain module", "./converter/temperatureConverter"],
        ["the private converter arithmetic", "./converter/converterArithmetic"],
        ["converter arithmetic through the alias", "@/module/tool/converter/converterArithmetic"],
    ])("flags the registry importing %s", (_name, specifier) => {
        expect(findImplementationDirectoryImport(`import { value } from "${specifier}"\nexport const list = [value]`)).toEqual([specifier])
    })

    it("flags metadata that reaches a converter component", () => {
        const next = new Map(base)
            .set("src/module/tool/converter/TemperatureConverterTool.tsx", "export function TemperatureConverterTool() { return null }")
            .set("src/module/tool/registry.ts", 'import { TemperatureConverterTool } from "./converter/TemperatureConverterTool"\nexport const list = [TemperatureConverterTool]')
        expect(findLoadingViolation(next, ["src/module/tool/registry.ts"])).toEqual(["src/module/tool/registry.ts -> src/module/tool/converter/TemperatureConverterTool.tsx"])
    })

    it("ignores type-only imports because they are erased at build time", () => {
        const next = new Map(base).set("src/module/tool/registry.ts", 'import type { CalculatorTool } from "./math/CalculatorTool"\nexport type Alias = typeof CalculatorTool')
        expect(findLoadingViolation(next, ["src/module/tool/registry.ts"])).toEqual([])
    })
})
