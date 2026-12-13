import { describe, expect, it } from "vitest";
import { AREA_UNIT_LIST, convertArea } from "./areaConverter";
import { convertDataStorage, DATA_STORAGE_UNIT_LIST } from "./dataStorageConverter";
import { convertEnergy, ENERGY_UNIT_LIST } from "./energyConverter";
import { convertPressure, PRESSURE_UNIT_LIST } from "./pressureConverter";
import { convertSpeed, SPEED_UNIT_LIST } from "./speedConverter";
import { convertTemperature, TEMPERATURE_UNIT_LIST } from "./temperatureConverter";
import { convertVolume, VOLUME_UNIT_LIST } from "./volumeConverter";

// The shared arithmetic bounds (48 integer digits, 100 fractional digits, no zero shown for a nonzero input) must hold for
// every ordered unit pair of every converter at both ends of the accepted input range. The limits below are the frozen
// specification values, not read from production constants.
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;
const SMALLEST = `0.${"0".repeat(23)}1`;
const DISPLAY = /^-?(\d{1,48})(\.\d{1,100})?$/;

interface Conversion {
    ok: boolean;
    text?: string;
    code?: string;
}

interface Domain {
    name: string;
    unit: readonly { id: string }[];
    convert: (raw: string, from: string, to: string) => Conversion;
}

const DOMAIN: Domain[] = [
    { name: "temperature", unit: TEMPERATURE_UNIT_LIST, convert: (raw, from, to) => convertTemperature(raw, from as never, to as never) },
    { name: "volume", unit: VOLUME_UNIT_LIST, convert: (raw, from, to) => convertVolume(raw, from as never, to as never) },
    { name: "area", unit: AREA_UNIT_LIST, convert: (raw, from, to) => convertArea(raw, from as never, to as never) },
    { name: "speed", unit: SPEED_UNIT_LIST, convert: (raw, from, to) => convertSpeed(raw, from as never, to as never) },
    { name: "data storage", unit: DATA_STORAGE_UNIT_LIST, convert: (raw, from, to) => convertDataStorage(raw, from as never, to as never) },
    { name: "pressure", unit: PRESSURE_UNIT_LIST, convert: (raw, from, to) => convertPressure(raw, from as never, to as never) },
    { name: "energy", unit: ENERGY_UNIT_LIST, convert: (raw, from, to) => convertEnergy(raw, from as never, to as never) },
];

describe("converter family result bounds across every ordered unit pair", () => {
    it("covers the 550 ordered pairs of the seven converters, keeping the 422 pairs of the v0.7.0 five and the 486 of six", () => {
        const count = DOMAIN.map(domain => domain.unit.length ** 2);
        expect(count).toEqual([9, 144, 100, 25, 144, 64, 64]);
        expect(count.slice(0, 5).reduce((sum, one) => sum + one, 0)).toBe(422);
        expect(count.slice(0, 6).reduce((sum, one) => sum + one, 0)).toBe(486);
        expect(count.reduce((sum, one) => sum + one, 0)).toBe(550);
    });

    describe.each(DOMAIN)("$name", domain => {
        it.each([["largest", LARGEST], ["smallest", SMALLEST]])("converts the %s accepted input between every pair within the display bounds", (_name, raw) => {
            for (const from of domain.unit) {
                for (const to of domain.unit) {
                    const result = domain.convert(raw, from.id, to.id);
                    expect(result, `${from.id} -> ${to.id}`).toMatchObject({ ok: true });
                    expect(result.text, `${from.id} -> ${to.id}`).toMatch(DISPLAY);
                    // A nonzero input never displays as zero, and a typed overflow is never produced for accepted input.
                    expect(result.text, `${from.id} -> ${to.id}`).not.toMatch(/^-?0(\.0*)?$/);
                }
            }
        });
    });

    // Energy is the signed member of the new converters: its negative extrema obey the same bounds.
    it.each([["largest negative", `-${LARGEST}`], ["smallest negative", `-${SMALLEST}`]])("converts the %s accepted energy input between every pair within the display bounds", (_name, raw) => {
        const energy = DOMAIN.find(domain => domain.name === "energy")!;
        for (const from of energy.unit) {
            for (const to of energy.unit) {
                const result = energy.convert(raw, from.id, to.id);
                expect(result, `${from.id} -> ${to.id}`).toMatchObject({ ok: true });
                expect(result.text, `${from.id} -> ${to.id}`).toMatch(/^-(\d{1,48})(\.\d{1,100})?$/);
                expect(result.text, `${from.id} -> ${to.id}`).not.toMatch(/^-?0(\.0*)?$/);
            }
        }
    });
});
