/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import jsQR from "jsqr";
import { COUNTER_GUIDE_DECOMPOSED, COUNTER_GUIDE_FAMILY, JSON_GUIDE_EXAMPLE, JSON_GUIDE_MEMBER, QR_GUIDE_EXAMPLE, getToolGuide } from "./guide";
import { JsonFormatterTool } from "./developer/JsonFormatterTool";
import { formatJson, minifyJson } from "./developer/jsonFormat";
import { WordCharacterCounterTool } from "./text/WordCharacterCounterTool";
import { measureText } from "./text/textMetric";
import { QrCodeGeneratorTool } from "./everyday/QrCodeGeneratorTool";
import { generateQrRaster, QR_MAX_PAYLOAD_BYTES } from "./everyday/qrCode";
import { LengthConverterTool } from "./everyday/LengthConverterTool";
import { WeightConverterTool } from "./everyday/WeightConverterTool";
import { extractHtmlText } from "./text/extractHtmlText";
import { CalculatorTool } from "./math/CalculatorTool";
import { TimeArithmeticTool } from "./time/TimeArithmeticTool";
import { calculateTime } from "./time/timeArithmetic";
import { TimestampDateConverterTool } from "./time/TimestampDateConverterTool";
import { convertTimestampDate } from "./time/timestampDateConverter";
import { AgeCalculatorTool } from "./time/AgeCalculatorTool";
import { calculateAge } from "./time/ageCalculator";
import { PercentageCalculatorTool } from "./math/PercentageCalculatorTool";
import { calculatePercentage } from "./math/percentageCalculator";
import { TemperatureConverterTool } from "./converter/TemperatureConverterTool";
import { convertTemperature } from "./converter/temperatureConverter";
import { VolumeConverterTool } from "./converter/VolumeConverterTool";
import { convertVolume } from "./converter/volumeConverter";
import { AreaConverterTool } from "./converter/AreaConverterTool";
import { convertArea } from "./converter/areaConverter";
import { SpeedConverterTool } from "./converter/SpeedConverterTool";
import { convertSpeed } from "./converter/speedConverter";
import { DataStorageConverterTool } from "./converter/DataStorageConverterTool";
import { convertDataStorage } from "./converter/dataStorageConverter";
import { PressureConverterTool } from "./converter/PressureConverterTool";
import { convertPressure } from "./converter/pressureConverter";
import { EnergyConverterTool } from "./converter/EnergyConverterTool";
import { PowerConverterTool } from "./converter/PowerConverterTool";
import { convertEnergy } from "./converter/energyConverter";
import { convertPower } from "./converter/powerConverter";
import { FuelEconomyConverterTool } from "./converter/FuelEconomyConverterTool";
import { convertFuelEconomy } from "./converter/fuelEconomyConverter";
import { convertAngle } from "./converter/angleConverter";

vi.mock("@/module/observability", () => ({ trackEvent: vi.fn() }));
let host: HTMLDivElement, root: Root;
beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => {
    await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals();
});

it.each([
    { id: "length-converter", Component: LengthConverterTool, example: "3.28084 ft", to: "cm", second: "100 cm", units: ["m", "km", "cm", "mm", "inch", "ft", "yd", "mile"] },
    { id: "weight-converter", Component: WeightConverterTool, example: "2.204623 lb", to: "g", second: "1000 g", units: ["g", "kg", "lb", "oz"] },
])("verifies $id guide examples against rendered conversion output", async ({ id, Component, example, to, second, units }) => {
    await act(async () => root.render(createElement(Component, { toolId: id })));
    const guide = getToolGuide(id)!;
    const prose = guide.section.map(section => section.text).join(" ");
    expect(prose).toContain(example);
    expect(host.textContent).toContain(example);
    const labels = [...host.querySelectorAll("label")].map(label => label.textContent!.trim());
    expect(labels).toEqual(["Value", "From", "To"]);
    for (const label of labels) expect(guide.instruction.join(" ")).toContain(label);
    const select = host.querySelectorAll("select")[1];
    expect([...select.options].map(option => option.value)).toEqual(units);
    await act(async () => { select.value = to; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(host.textContent).toContain(second);
    expect(prose).toContain(second);
    const input = host.querySelector("input")!;
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "");
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.textContent).toContain("Invalid input: enter a number.");
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Invalid input: enter a number.");
    expect(prose).toContain("Invalid input: enter a number.");
    expect(prose).toContain("Result is out of range for this conversion.");
});

it("verifies the HTML guide example and CSS visibility limitation through the real parser", () => {
    const html = "<p>Hello <strong>world</strong><br>Next line</p><script>ignored()</script>";
    const prose = getToolGuide("html-text-extractor")!.section.map(section => section.text).join(" ");
    expect(prose).toContain("structural extraction");
    expect(extractHtmlText(html)).toEqual({ ok: true, value: "Hello world\nNext line" });
    expect(extractHtmlText('<p style="display:none">Hidden</p><style>p{color:red}</style><p>Shown</p>')).toEqual({ ok: true, value: "Hidden\nShown" });
    expect(extractHtmlText(" ")).toEqual({ ok: true, value: "" });
});

async function evaluate(expression: string) {
    await act(async () => root.render(createElement(CalculatorTool, { toolId: "calculator", query: { expr: expression } })));
    const input = host.querySelector("input")!;
    await act(async () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    return host.querySelector("output")?.textContent ?? host.textContent;
}

it.each([
    ["2 + 3 * 4", "14"],
    ["(2 + 3) * 4", "20"],
    ["7 / 2", "3.5"],
    ["0.5 + 0.25", "0.75"],
    ["-5 + 2", "-3"],
    ["2 * (-3)", "-6"],
    ["2 * -3", "-6"],
    ["2 / -2", "-1"],
    ["1--2", "3"],
    ["-(2 + 3)", "-5"],
    ["--2", "2"],
    ["1 / 3", "0.333333333333"],
    ["0.1 + 0.2", "0.3"],
])("verifies the calculator guide example %s = %s against the real component", async (expression, result) => {
    const prose = getToolGuide("calculator")!.section.map(section => section.text).join(" ");
    expect(await evaluate(expression)).toBe(result);
    expect(prose).toContain(expression);
    expect(prose).toContain(result);
});

it.each([
    ["2 &", 'Invalid character: "&"'],
    ["", "Enter an expression to calculate."],
    ["2 +", "Invalid expression."],
    ["(2 + 3", "Mismatched parentheses."],
    ["2(3)", "Invalid expression."],
    ["1 / 0", "Result is not finite."],
    ["2 ** 3", "Invalid expression."],
])("verifies the calculator guide limitation %s -> %s", async (expression, message) => {
    const prose = getToolGuide("calculator")!.section.map(section => section.text).join(" ");
    expect(await evaluate(expression)).toContain(message);
    expect(host.querySelector("output")).toBeNull();
    if (expression !== "2 ** 3") expect(prose).toContain(message);
});

it("labels the calculator controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(CalculatorTool, { toolId: "calculator" })));
    const guide = getToolGuide("calculator")!;
    expect([...host.querySelectorAll("label")].map(label => label.textContent!.trim())).toEqual(["Expression"]);
    expect(host.textContent).toContain("Result");
    const buttons = [...host.querySelectorAll("button")].map(button => button.textContent);
    for (const label of ["C", "⌫", "="]) expect(buttons).toContain(label);
    expect(guide.instruction.join(" ")).toContain("Expression");
});

it.each([
    ["01:50", "add", "00:20", "02:10"],
    ["50:00", "add", "50:00", "100:00"],
    ["02:00", "subtract", "00:45", "01:15"],
    ["01:30", "subtract", "01:30", "00:00"],
    ["120:05", "add", "00:00", "120:05"],
] as const)("verifies time arithmetic example %s %s %s = %s through calculateTime", (left, operation, right, value) => {
    expect(calculateTime(left, operation, right)).toEqual({ ok: true, value });
    const prose = getToolGuide("time-arithmetic")!.section.map(section => section.text).join(" ");
    expect(prose).toContain(value);
});

it("verifies time arithmetic validation claims", () => {
    expect(calculateTime("01:5", "add", "00:20")).toEqual({ ok: false, error: "invalid-left" });
    expect(calculateTime("01:60", "add", "00:20")).toEqual({ ok: false, error: "invalid-left" });
    expect(calculateTime("-1:00", "add", "00:20")).toEqual({ ok: false, error: "invalid-left" });
    expect(calculateTime("01:00", "add", "-0:30")).toEqual({ ok: false, error: "invalid-right" });
    expect(calculateTime("00:45", "subtract", "02:00")).toEqual({ ok: false, error: "negative-result" });
    expect(calculateTime("150119987579016:32", "add", "00:00")).toEqual({ ok: false, error: "invalid-left" });
    expect(calculateTime("150119987579016:31", "add", "00:01")).toEqual({ ok: false, error: "result-out-of-range" });
    expect(getToolGuide("time-arithmetic")!.section.map(section => section.text).join(" ")).toContain("150119987579016:31");
    expect(calculateTime("25:00", "add", "00:00")).toEqual({ ok: true, value: "25:00" });
    expect(calculateTime("9:05", "add", "00:00")).toEqual({ ok: true, value: "09:05" });
});

it("verifies the time arithmetic labels, result placeholder and negative-result alert in the real component", async () => {
    await act(async () => root.render(createElement(TimeArithmeticTool, { toolId: "time-arithmetic" })));
    const guide = getToolGuide("time-arithmetic")!;
    expect([...host.querySelectorAll("label")].map(label => label.textContent!.trim())).toEqual(["Time A", "Operation", "Time B"]);
    expect([...host.querySelectorAll("option")].map(option => option.textContent)).toEqual(["+ Add", "- Subtract"]);
    expect(host.textContent).toContain("--:--");
    const setValue = async (element: HTMLInputElement | HTMLSelectElement, value: string, eventName: string, prototype: object) => {
        await act(async () => {
            Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
            element.dispatchEvent(new Event(eventName, { bubbles: true }));
        });
    };
    const [a, b] = [...host.querySelectorAll("input")];
    await setValue(a, "01:50", "input", HTMLInputElement.prototype);
    await setValue(b, "00:20", "input", HTMLInputElement.prototype);
    expect(host.textContent).toContain("02:10");
    await setValue(host.querySelector("select")!, "subtract", "change", HTMLSelectElement.prototype);
    await setValue(a, "00:45", "input", HTMLInputElement.prototype);
    await setValue(b, "02:00", "input", HTMLInputElement.prototype);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Subtraction cannot produce a negative time value.");
    await setValue(a, "01:5", "input", HTMLInputElement.prototype);
    expect(host.textContent).toContain("Use HH:MM with two-digit minutes");
    expect(host.textContent).toContain("--:--");
    expect(guide.instruction.join(" ")).toContain("Time A");
    expect(guide.section.map(section => section.text).join(" ")).toContain("negative time value");
});

it.each([
    ["1704067200", "seconds", "2024-01-01T00:00:00.000Z", "1704067200", "1704067200000"],
    ["-0.001", "seconds", "1969-12-31T23:59:59.999Z", "-0.001", "-1"],
    ["-1", "seconds", "1969-12-31T23:59:59.000Z", "-1", "-1000"],
] as const)("verifies the timestamp guide example %s %s -> %s through convertTimestampDate", (timestamp, unit, utcIso, seconds, milliseconds) => {
    const result = convertTimestampDate({ mode: "timestamp-to-date", unit, timestamp });
    expect(result.ok && [result.value.utcIso, result.value.unixSeconds, result.value.unixMilliseconds]).toEqual([utcIso, seconds, milliseconds]);
    const prose = proseOf("timestamp-date-converter");
    expect(prose).toContain(timestamp);
    expect(prose).toContain(utcIso);
});

it("verifies the timestamp guide date example and that the unit is never guessed", () => {
    const result = convertTimestampDate({ mode: "date-to-timestamp", date: "2024-01-01", time: "08:00", offset: "+08:00" });
    expect(result.ok && [result.value.utcIso, result.value.unixSeconds]).toEqual(["2024-01-01T00:00:00.000Z", "1704067200"]);
    const prose = proseOf("timestamp-date-converter");
    for (const text of ["Date 2024-01-01, Time 08:00 and UTC offset +08:00", "2024-01-01T00:00:00.000Z", "1704067200 seconds", "1704067200000"]) expect(prose).toContain(text);
    const asMilliseconds = convertTimestampDate({ mode: "timestamp-to-date", unit: "milliseconds", timestamp: "1704067200" });
    expect(asMilliseconds.ok && asMilliseconds.value.utcIso).toBe("1970-01-20T17:21:07.200Z");
});

it.each([
    [{ mode: "date-to-timestamp", date: "2024-01-01", time: "08:00", offset: "-00:00" }, "negative-zero-offset", "offset"],
    [{ mode: "date-to-timestamp", date: "2024-01-01", time: "08:00", offset: "z" }, "invalid-format", "offset"],
    [{ mode: "date-to-timestamp", date: "2024-01-01", time: "24:00", offset: "Z" }, "invalid-format", "time"],
    [{ mode: "date-to-timestamp", date: "2024-01-01", time: "23:59:60", offset: "Z" }, "invalid-format", "time"],
    [{ mode: "date-to-timestamp", date: "0001-01-01", time: "00:00", offset: "+00:01" }, "out-of-range", "date"],
    [{ mode: "timestamp-to-date", unit: "seconds", timestamp: "1,704,067,200" }, "invalid-format", "timestamp"],
    [{ mode: "timestamp-to-date", unit: "seconds", timestamp: "1.7e9" }, "invalid-format", "timestamp"],
    [{ mode: "timestamp-to-date", unit: "milliseconds", timestamp: "253402300800000" }, "out-of-range", "timestamp"],
] as const)("verifies the timestamp guide input-format and range claim %#", (input, code, field) => {
    expect(convertTimestampDate(input)).toEqual({ ok: false, code, field });
});

it("verifies the timestamp guide's supported range boundaries", () => {
    const first = convertTimestampDate({ mode: "timestamp-to-date", unit: "milliseconds", timestamp: "-62135596800000" });
    const last = convertTimestampDate({ mode: "timestamp-to-date", unit: "milliseconds", timestamp: "253402300799999" });
    expect(first.ok && first.value.utcIso).toBe("0001-01-01T00:00:00.000Z");
    expect(last.ok && last.value.utcIso).toBe("9999-12-31T23:59:59.999Z");
    const prose = proseOf("timestamp-date-converter");
    expect(prose).toContain("0001-01-01T00:00:00.000Z to 9999-12-31T23:59:59.999Z");
});

it("labels the timestamp converter controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(TimestampDateConverterTool, { toolId: "timestamp-date-converter" })));
    const instruction = getToolGuide("timestamp-date-converter")!.instruction.join(" ");
    const labelText = () => [...host.querySelectorAll("label")].map(label => label.textContent!.trim());
    expect(labelText()).toEqual(["Conversion mode", "Unix timestamp", "Timestamp unit"]);
    const mode = host.querySelector<HTMLSelectElement>("#timestamp-mode")!;
    expect([...mode.options].map(option => option.textContent)).toEqual(["Timestamp to date", "Date to timestamp"]);
    expect([...host.querySelector<HTMLSelectElement>("#timestamp-unit")!.options].map(option => option.textContent)).toEqual(["Seconds", "Milliseconds"]);
    const buttonText = [...host.querySelectorAll("button")].map(button => button.textContent!.trim());
    for (const name of ["Convert", "Use now"]) expect(buttonText).toContain(name);
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(mode, "date-to-timestamp");
        mode.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(labelText()).toEqual(["Conversion mode", "Date", "Time", "UTC offset"]);
    for (const name of ["Conversion mode", "Timestamp to date", "Date to timestamp", "Unix timestamp", "Timestamp unit", "Seconds", "Milliseconds", "Date", "Time", "UTC offset", "Convert", "Use now", "Copy"]) {
        expect(instruction).toContain(name);
    }
});

it.each([
    ["1990-06-15", "2026-12-03", "36 years, 5 months and 18 days", [36, 5, 18]],
    ["2025-01-31", "2025-02-28", "one month is completed on 2025-02-28", [0, 1, 0]],
    ["2025-01-31", "2025-03-31", "two months on 2025-03-31", [0, 2, 0]],
    ["2020-02-29", "2021-02-28", "1 year, 0 months and 0 days", [1, 0, 0]],
] as const)("verifies the age guide example %s to %s through calculateAge", (birth, reference, phrase, expected) => {
    const result = calculateAge(birth, reference);
    expect(result.ok && [result.value.years, result.value.months, result.value.days]).toEqual(expected);
    const prose = proseOf("age-calculator");
    expect(prose).toContain(birth);
    expect(prose).toContain(reference);
    expect(prose).toContain(phrase);
});

it("verifies the age guide's completed-month, elapsed-period and birthday claims through calculateAge", () => {
    const prose = proseOf("age-calculator");
    const worked = calculateAge("1990-06-15", "2026-12-03");
    expect(worked.ok && worked.value.totalMonths).toBe(437);
    expect(prose).toContain("the 437th month is completed on 2026-11-15, and 18 days follow it");
    expect(worked.ok && worked.value.nextBirthday).toEqual({ year: 2027, month: 6, day: 15 });
    expect(worked.ok && worked.value.daysUntilBirthday).toBe(194);
    expect(prose).toContain("the next birthday is 2027-06-15, 194 days later");

    const week = calculateAge("2024-01-01", "2024-01-08");
    expect(week.ok && [week.value.totalDays, week.value.totalWeeks]).toEqual([7, 1]);
    expect(prose).toContain("From 2024-01-01 to 2024-01-08 there are 7 elapsed days and 1 completed week");
    const sixDays = calculateAge("2024-01-01", "2024-01-07");
    expect(sixDays.ok && [sixDays.value.totalDays, sixDays.value.totalWeeks]).toEqual([6, 0]);
    expect(prose).toContain("6 elapsed days make 0 completed weeks");
    const leap = calculateAge("2024-02-28", "2024-03-01");
    expect(leap.ok && leap.value.totalDays).toBe(2);
    expect(prose).toContain("From 2024-02-28 to 2024-03-01 there are 2 elapsed days");

    const nonLeapBirthday = calculateAge("2020-02-29", "2021-02-28");
    expect(nonLeapBirthday.ok && nonLeapBirthday.value.birthdayToday).toBe(true);
    expect(nonLeapBirthday.ok && nonLeapBirthday.value.daysUntilBirthday).toBe(0);
    expect(prose).toContain("Birthday today and a countdown of 0");
    const leapAgain = calculateAge("2020-02-29", "2023-03-01");
    expect(leapAgain.ok && leapAgain.value.nextBirthday).toEqual({ year: 2024, month: 2, day: 29 });
    expect(prose).toContain("on February 29 in leap years");

    expect(calculateAge("2023-02-29", "2024-01-01")).toEqual({ ok: false, code: "invalid-date", field: "birth" });
    expect(prose).toContain("impossible dates such as 2023-02-29");
    expect(calculateAge("2024-01-02", "2024-01-01")).toEqual({ ok: false, code: "reference-before-birth", field: "reference" });
    const range = calculateAge("0001-01-01", "9999-12-31");
    expect(range.ok && range.value.nextBirthday).toBeNull();
    expect(prose).toContain("from 0001-01-01 to 9999-12-31");
    expect(prose).toContain("outside the supported date range");
    expect(prose).toContain("not a legal age or eligibility decision");
});

it("labels the age calculator controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(AgeCalculatorTool, { toolId: "age-calculator" })));
    const instruction = getToolGuide("age-calculator")!.instruction.join(" ");
    expect([...host.querySelectorAll("label")].map(label => label.textContent!.trim())).toEqual(["Date of birth", "Age on"]);
    const buttonText = [...host.querySelectorAll("button")].map(button => button.textContent!.trim());
    expect(buttonText).toEqual(["Calculate age", "Use today", "Reset"]);
    for (const name of ["Date of birth", "Age on", "Calculate age", "Use today", "Reset", "Copy summary"]) {
        expect(instruction).toContain(name);
    }
});

it.each([
    [{ mode: "percent-of", a: "15", b: "240" }, "15% of 240 is 36", "36"],
    [{ mode: "part-of-whole", a: "45", b: "180" }, "45 is 25% of 180", "25"],
    [{ mode: "percent-change", a: "80", b: "100" }, "from 80 to 100 is a 25% increase", "25"],
    [{ mode: "percent-change", a: "100", b: "80" }, "from 100 to 80 is a 20% decrease, shown as -20%", "-20"],
    [{ mode: "adjust-by-percent", a: "250", b: "20", direction: "decrease" }, "250 decreased by 20% is 200", "200"],
    [{ mode: "adjust-by-percent", a: "250", b: "20", direction: "increase" }, "250 increased by 20% is 300", "300"],
    [{ mode: "percent-difference", a: "80", b: "100" }, "80 and 100 have a percentage difference of approximately 22.222222222222%", "22.222222222222"],
    [{ mode: "percent-difference", a: "100", b: "80" }, "gives the same answer in either order", "22.222222222222"],
    [{ mode: "part-of-whole", a: "-10", b: "20" }, "-10 as a percentage of 20 is -50%", "-50"],
    [{ mode: "percent-change", a: "100", b: "-50" }, "100 to -50 is a 150% decrease", "-150"],
    [{ mode: "adjust-by-percent", a: "250", b: "120", direction: "decrease" }, "250 decreased by 120% is -50", "-50"],
    [{ mode: "percent-of", a: "0.1", b: "0.3" }, "0.1% of 0.3 is exactly 0.0003", "0.0003"],
    [{ mode: "part-of-whole", a: "1", b: "3" }, "1 as a percentage of 3 shows 33.333333333333%", "33.333333333333"],
] as const)("verifies the percentage guide example %j through calculatePercentage", (input, phrase, value) => {
    const result = calculatePercentage(input);
    expect(result.ok && result.value).toBe(value);
    expect(proseOf("percentage-calculator")).toContain(phrase);
});

it("verifies the percentage guide's rounding, direction, rejection and limit claims through calculatePercentage", () => {
    const prose = proseOf("percentage-calculator");
    const exact = calculatePercentage({ mode: "percent-of", a: "0.1", b: "0.3" });
    expect(exact.ok && exact.rounded).toBe(false);
    const repeating = calculatePercentage({ mode: "part-of-whole", a: "1", b: "3" });
    expect(repeating.ok && repeating.rounded).toBe(true);
    expect(prose).toContain("Rounded to 12 decimal places, even if the displayed value is 0");
    const tiny = calculatePercentage({ mode: "percent-of", a: "0.000000000001", b: "0.000000000001" });
    expect(tiny.ok && [tiny.value, tiny.rounded]).toEqual(["0", true]);
    const tinyDecrease = calculatePercentage({ mode: "percent-change", a: "999999999999999.999999999999", b: "999999999999999.999999999998" });
    expect(tinyDecrease.ok && [tinyDecrease.value, tinyDecrease.comparison]).toEqual(["0", "decrease"]);
    expect(prose).toContain("a tiny decrease that displays as 0% is still labelled Decrease");
    const tie = calculatePercentage({ mode: "percent-of", a: "0.00000000005", b: "1" });
    expect(tie.ok && tie.value).toBe("0.000000000001");
    expect(prose).toContain("with halves rounded away from zero");
    expect(calculatePercentage({ mode: "part-of-whole", a: "10", b: "0" })).toEqual({ ok: false, code: "zero-denominator", field: "b" });
    expect(prose).toContain("The whole cannot be zero");
    expect(calculatePercentage({ mode: "percent-change", a: "-100", b: "-50" })).toEqual({ ok: false, code: "domain-violation", field: "a" });
    expect(prose).toContain("Percentage change needs an original value greater than zero");
    expect(calculatePercentage({ mode: "percent-difference", a: "0", b: "0" })).toEqual({ ok: false, code: "zero-denominator", field: "a" });
    expect(prose).toContain("not both zero");
    for (const accepted of ["15", "-15", "0.125", ".5", "1."]) {
        expect(calculatePercentage({ mode: "percent-of", a: accepted, b: "1" }).ok).toBe(true);
        expect(prose).toContain(accepted);
    }
    for (const rejected of ["1,000", "1e3", "15%", "1 5"]) {
        expect(calculatePercentage({ mode: "percent-of", a: rejected, b: "1" })).toEqual({ ok: false, code: "invalid-operand", field: "a" });
    }
    expect(prose).toContain("exponents such as 1e3");
    expect(calculatePercentage({ mode: "percent-of", a: "1".repeat(16), b: "1" })).toEqual({ ok: false, code: "too-many-integer-digits", field: "a" });
    expect(calculatePercentage({ mode: "percent-of", a: `0.${"1".repeat(13)}`, b: "1" })).toEqual({ ok: false, code: "too-many-fraction-digits", field: "a" });
    expect(prose).toContain("up to 15 digits before the decimal point and 12 after it");
    expect(calculatePercentage({ mode: "percent-of", a: " ".repeat(63) + "15", b: "1" })).toEqual({ ok: false, code: "operand-too-long", field: "a" });
    expect(prose).toContain("at most 64 characters including surrounding spaces");
    const largest = calculatePercentage({ mode: "percent-change", a: "0.000000000001", b: "-999999999999999.999999999999" });
    expect(largest.ok && largest.value.replace("-", "")).toHaveLength(30);
    expect(prose).toContain("up to 30 digits before the decimal point");
    expect(prose).not.toContain("locally in your browser");
});

it("labels the percentage calculator controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(PercentageCalculatorTool, { toolId: "percentage-calculator" })));
    const instruction = getToolGuide("percentage-calculator")!.instruction.join(" ");
    const prose = proseOf("percentage-calculator");
    expect([...host.querySelectorAll("label")].map(label => label.textContent!.trim())).toEqual(["Calculation type", "Percentage (%)", "Number"]);
    const optionText = [...host.querySelectorAll<HTMLSelectElement>("#percentage-mode option")].map(option => option.textContent!);
    for (const name of optionText) expect(prose).toContain(name);
    expect([...host.querySelectorAll("button")].map(button => button.textContent!.trim())).toEqual(["Calculate", "Reset"]);
    for (const name of ["Calculation type", "Adjustment direction", "Increase or decrease by a percentage", "Calculate", "Copy result", "Reset", "Percentage of a number"]) {
        expect(instruction).toContain(name);
    }
    const select = host.querySelector<HTMLSelectElement>("#percentage-mode")!;
    await act(async () => { select.value = "adjust-by-percent"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect([...host.querySelectorAll("label")].map(label => label.textContent!.trim())).toEqual(["Calculation type", "Adjustment direction", "Original value", "Percentage (%)"]);
});

it.each([
    ["0", "c", "f", "32", "gives 32 °F"],
    ["100", "c", "k", "373.15", "373.15 K"],
    ["0", "k", "c", "-273.15", "-273.15 °C"],
    ["0", "k", "f", "-459.67", "-459.67 °F"],
    ["1", "c", "f", "33.8", "a reading of 1 °C is 33.8 °F"],
    ["1", "f", "c", "-17.2222222222222222", "1 °F is about -17.2222222222222222 °C"],
] as const)("verifies the temperature guide example %s %s to %s through convertTemperature", (raw, from, to, value, phrase) => {
    const result = convertTemperature(raw, from, to);
    expect(result.ok && result.text).toBe(value);
    expect(proseOf("temperature-converter")).toContain(phrase);
});

it("verifies the temperature guide's absolute-zero, rounding and input claims through convertTemperature", () => {
    const prose = proseOf("temperature-converter");
    for (const [raw, unit] of [["-0.01", "k"], ["-273.16", "c"], ["-459.68", "f"]] as const) {
        expect(convertTemperature(raw, unit, unit)).toMatchObject({ ok: false, code: "below-absolute-zero" });
    }
    expect(prose).toContain("even when From and To are the same unit");
    const repeating = convertTemperature("1", "f", "c");
    expect(repeating.ok && repeating.rounded).toBe(true);
    expect(prose).toContain("Rounded to 18 significant digits");
    expect(convertTemperature("1".repeat(31), "c", "f")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(convertTemperature(`0.${"1".repeat(25)}`, "c", "f")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("up to 30 digits before the decimal point and 24 after it");
    for (const rejected of ["1,000", "1 5", "1e3"]) expect(convertTemperature(rejected, "c", "f")).toMatchObject({ ok: false, code: "invalid-value" });
    expect(prose).toContain("exponents such as 1e3");
    expect(prose).toContain("NIST SP 811");
});

it("labels the temperature converter controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(TemperatureConverterTool, { toolId: "temperature-converter" })));
    const instruction = getToolGuide("temperature-converter")!.instruction.join(" ");
    const label = [...host.querySelectorAll("label")].map(one => one.textContent!.trim());
    expect(label).toEqual(["Value", "From", "To"]);
    const button = [...host.querySelectorAll("button")].map(one => one.textContent!.trim());
    expect(button).toEqual(["Convert", "Swap units", "Reset"]);
    for (const name of [...label, ...button, "Copy result"]) expect(instruction).toContain(name);
});

it.each([
    ["1", "us-gal", "l", "3.785411784", "gives 3.785411784 L"],
    ["2", "l", "ml", "2000", "gives 2000 mL"],
    ["1", "imp-gal", "l", "4.54609", "1 Imperial gallon is 4.54609 L"],
    ["1", "us-gal", "imp-gal", "0.832674184628988867", "about 0.832674184628988867 Imperial gallons"],
    ["1", "us-fl-oz", "ml", "29.5735295625", "1 US fluid ounce is 29.5735295625 mL"],
    ["1", "imp-fl-oz", "ml", "28.4130625", "1 Imperial fluid ounce is 28.4130625 mL"],
    ["1", "l", "us-gal", "0.264172052358148415", "1 L is about 0.264172052358148415 US liquid gal"],
    ["1", "us-gal", "us-fl-oz", "128", "it holds 128 US fluid ounces"],
    ["1", "imp-gal", "imp-fl-oz", "160", "holds 160 Imperial fluid ounces"],
] as const)("verifies the volume guide example %s %s to %s through convertVolume", (raw, from, to, value, phrase) => {
    const result = convertVolume(raw, from, to);
    expect(result.ok && result.text).toBe(value);
    expect(proseOf("volume-converter")).toContain(phrase);
});

it("verifies the volume guide's negative, rounding and input claims through convertVolume", () => {
    const prose = proseOf("volume-converter");
    expect(convertVolume("-1", "l", "l")).toMatchObject({ ok: false, code: "negative-value" });
    expect(convertVolume("0", "l", "us-gal")).toMatchObject({ ok: true, text: "0" });
    expect(prose).toContain("Volumes cannot be negative; zero is accepted.");
    const repeating = convertVolume("1", "l", "us-gal");
    expect(repeating.ok && repeating.rounded).toBe(true);
    expect(prose).toContain("Rounded to 18 significant digits");
    expect(convertVolume("1".repeat(31), "l", "ml")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(convertVolume(`0.${"1".repeat(25)}`, "l", "ml")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("up to 30 digits before the decimal point and 24 after it");
    for (const rejected of ["1,000", "1 5", "1e3"]) expect(convertVolume(rejected, "l", "ml")).toMatchObject({ ok: false, code: "invalid-value" });
    expect(prose).toContain("exponents such as 1e3");
    for (const unsupported of ["us-cup", "us-dry-gal", "us-tbsp"]) expect(convertVolume("1", unsupported as "l", "l")).toMatchObject({ ok: false, code: "invalid-unit" });
    expect(prose).toContain("US dry measures, cups, tablespoons, teaspoons and barrels are not supported");
    for (const source of ["National Institute of Standards and Technology", "Code of Federal Regulations", "Weights and Measures Act 1985"]) expect(prose).toContain(source);
});

it("labels the volume converter controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(VolumeConverterTool, { toolId: "volume-converter" })));
    const instruction = getToolGuide("volume-converter")!.instruction.join(" ");
    const label = [...host.querySelectorAll("label")].map(one => one.textContent!.trim());
    expect(label).toEqual(["Value", "From", "To"]);
    const button = [...host.querySelectorAll("button")].map(one => one.textContent!.trim());
    expect(button).toEqual(["Convert", "Swap units", "Reset"]);
    for (const name of [...label, ...button, "Copy result"]) expect(instruction).toContain(name);
});

it.each([
    ["1", "acre", "ft2", "43560", "gives 43560 ft²"],
    ["2", "m2", "mm2", "2000000", "gives 2000000 mm²"],
    ["1", "ft2", "m2", "0.09290304", "a square foot is 0.09290304 m²"],
    ["1", "m2", "ft2", "10.7639104167097223", "1 m² is about 10.7639104167097223 ft²"],
    ["1", "m2", "mm2", "1000000", "1 m² is 1000000 mm²"],
    ["1", "ha", "m2", "10000", "1 hectare (ha) is 10000 m²"],
    ["1", "acre", "m2", "4046.8564224", "which is 4046.8564224 m²"],
    ["1", "mi2", "m2", "2589988.110336", "1 square mile is 2589988.110336 m²"],
    ["1", "mi2", "acre", "640", "or 640 acres"],
    ["1", "ha", "acre", "2.47105381467165342", "1 ha is about 2.47105381467165342 ac"],
] as const)("verifies the area guide example %s %s to %s through convertArea", (raw, from, to, value, phrase) => {
    const result = convertArea(raw, from, to);
    expect(result.ok && result.text).toBe(value);
    expect(proseOf("area-converter")).toContain(phrase);
});

it("verifies the area guide's negative, rounding, survey-unit and input claims through convertArea", () => {
    const prose = proseOf("area-converter");
    expect(convertArea("-1", "m2", "m2")).toMatchObject({ ok: false, code: "negative-value" });
    expect(convertArea("0", "m2", "ft2")).toMatchObject({ ok: true, text: "0" });
    expect(prose).toContain("Areas cannot be negative; zero is accepted.");
    const repeating = convertArea("1", "m2", "ft2");
    expect(repeating.ok && repeating.rounded).toBe(true);
    expect(prose).toContain("Rounded to 18 significant digits");
    expect(convertArea("1".repeat(31), "m2", "ft2")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(convertArea(`0.${"1".repeat(25)}`, "m2", "ft2")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("up to 30 digits before the decimal point and 24 after it");
    for (const rejected of ["1,000", "1 5", "1e3"]) expect(convertArea(rejected, "m2", "ft2")).toMatchObject({ ok: false, code: "invalid-value" });
    expect(prose).toContain("exponents such as 1e3");
    for (const unsupported of ["us-survey-acre", "survey-ft2", "m"]) expect(convertArea("1", unsupported as "m2", "m2")).toMatchObject({ ok: false, code: "invalid-unit" });
    expect(prose).toContain("US survey acres and other US survey units are not supported");
    expect(prose).toContain("National Institute of Standards and Technology (NIST) SP 811 and Handbook 44");
});

it("labels the area converter controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(AreaConverterTool, { toolId: "area-converter" })));
    const instruction = getToolGuide("area-converter")!.instruction.join(" ");
    const label = [...host.querySelectorAll("label")].map(one => one.textContent!.trim());
    expect(label).toEqual(["Value", "From", "To"]);
    const button = [...host.querySelectorAll("button")].map(one => one.textContent!.trim());
    expect(button).toEqual(["Convert", "Swap units", "Reset"]);
    for (const name of [...label, ...button, "Copy result"]) expect(instruction).toContain(name);
});

it("points the Length guide to the separate Area and Volume converters", () => {
    const prose = proseOf("length-converter");
    expect(prose).toContain("use the Area Converter for areas and the Volume Converter for volumes");
    expect(prose).not.toContain("area or volume conversions are not available");
});

it.each([
    ["60", "mph", "km-h", "96.56064", "gives 96.56064 km/h"],
    ["1", "m-s", "km-h", "3.6", "gives 3.6 km/h"],
    ["1", "mph", "m-s", "0.44704", "1 mph is exactly 0.44704 m/s"],
    ["1", "mph", "km-h", "1.609344", "or 1.609344 km/h"],
    ["1", "ft-s", "m-s", "0.3048", "1 ft/s is 0.3048 m/s"],
    ["1", "ft-s", "km-h", "1.09728", "or 1.09728 km/h"],
    ["1", "knot", "km-h", "1.852", "is exactly 1.852 km/h"],
    ["900", "knot", "m-s", "463", "or 463/900 m/s"],
    ["100", "km-h", "mph", "62.137119223733397", "100 km/h is about 62.137119223733397 mph"],
    ["1", "knot", "m-s", "0.514444444444444444", "1 knot is about 0.514444444444444444 m/s"],
] as const)("verifies the speed guide example %s %s to %s through convertSpeed", (raw, from, to, value, phrase) => {
    const result = convertSpeed(raw, from, to);
    expect(result.ok && result.text).toBe(value);
    expect(proseOf("speed-converter")).toContain(phrase);
});

it("verifies the speed guide's negative, rounding, unsupported-quantity and input claims through convertSpeed", () => {
    const prose = proseOf("speed-converter");
    expect(convertSpeed("-1", "m-s", "m-s")).toMatchObject({ ok: false, code: "negative-value" });
    expect(convertSpeed("0", "km-h", "mph")).toMatchObject({ ok: true, text: "0" });
    expect(prose).toContain("it cannot be negative; zero is accepted.");
    const repeating = convertSpeed("100", "km-h", "mph");
    expect(repeating.ok && repeating.rounded).toBe(true);
    expect(convertSpeed("60", "mph", "km-h")).toMatchObject({ ok: true, rounded: false });
    expect(prose).toContain("Rounded to 18 significant digits");
    expect(convertSpeed("1".repeat(31), "km-h", "mph")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(convertSpeed(`0.${"1".repeat(25)}`, "km-h", "mph")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("up to 30 digits before the decimal point and 24 after it");
    for (const rejected of ["1,000", "1 5", "1e3"]) expect(convertSpeed(rejected, "km-h", "mph")).toMatchObject({ ok: false, code: "invalid-value" });
    expect(prose).toContain("exponents such as 1e3");
    for (const unsupported of ["mach", "min-per-mile", "mpg", "m-s2"]) expect(convertSpeed("1", unsupported as "m-s", "m-s")).toMatchObject({ ok: false, code: "invalid-unit" });
    expect(prose).toContain("Mach numbers");
    // The Speed Converter still does not convert fuel economy itself; it points to the Fuel Economy Converter.
    expect(prose).toContain("It does not convert fuel economy either");
    expect(prose).toContain("use the Fuel Economy Converter");
    expect(getToolGuide("speed-converter")!.relatedToolId).toEqual(["length-converter", "time-arithmetic", "fuel-economy-converter"]);
    expect(prose).toContain("National Institute of Standards and Technology (NIST) SP 811 and Handbook 44");
    expect(prose).not.toContain("Data Storage");
});

it("labels the speed converter controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(SpeedConverterTool, { toolId: "speed-converter" })));
    const instruction = getToolGuide("speed-converter")!.instruction.join(" ");
    const label = [...host.querySelectorAll("label")].map(one => one.textContent!.trim());
    expect(label).toEqual(["Value", "From", "To"]);
    const button = [...host.querySelectorAll("button")].map(one => one.textContent!.trim());
    expect(button).toEqual(["Convert", "Swap units", "Reset"]);
    for (const name of [...label, ...button, "Copy result"]) expect(instruction).toContain(name);
});

it.each([
    ["1", "GB", "GiB", "0.931322574615478515625", "gives 0.931322574615478515625 GiB"],
    ["1", "KiB", "B", "1024", "gives 1024 B"],
    ["1", "B", "bit", "8", "1 B is 8 bit"],
    ["1", "kB", "B", "1000", "1 kB is 1000 B"],
    ["1", "MB", "B", "1000000", "1 MB is 1000000 B"],
    ["1", "GB", "B", "1000000000", "1 GB is 1000000000 B"],
    ["1", "MiB", "B", "1048576", "1 MiB is 1048576 B"],
    ["1", "GiB", "B", "1073741824", "1 GiB is 1073741824 B"],
    ["1", "KiB", "kB", "1.024", "1 KiB is 1.024 kB"],
    ["1", "GiB", "GB", "1.073741824", "1 GiB is 1.073741824 GB"],
    ["0.5", "B", "bit", "4", "0.5 B is 4 bit"],
    ["1", "bit", "B", "0.125", "1 bit is 0.125 B"],
    ["1", "PiB", "bit", "9007199254740992", "1 PiB is 9007199254740992 bit"],
    ["9007199254740993", "bit", "B", "1125899906842624.125", "9007199254740993 bit is 1125899906842624.125 B"],
] as const)("verifies the data storage guide example %s %s to %s through convertDataStorage", (raw, from, to, value, phrase) => {
    const result = convertDataStorage(raw, from, to);
    expect(result).toEqual({ ok: true, text: value, rounded: false });
    expect(proseOf("data-storage-converter")).toContain(phrase);
});

it("verifies the data storage guide's prefix, case, exactness, scope and input claims through convertDataStorage", () => {
    const prose = proseOf("data-storage-converter");
    expect(convertDataStorage("1", "kB", "KiB")).toMatchObject({ ok: true, text: "0.9765625" });
    expect(prose).toContain("not two spellings of the same one, so kB and KiB differ, as do GB and GiB");
    for (const rejected of ["KB", "Kb", "Mb"]) expect(convertDataStorage("1", rejected as "kB", "B")).toMatchObject({ ok: false, code: "invalid-unit" });
    expect(prose).toContain("KB, Kb and Mb are not accepted as other names for kB or MB");
    expect(convertDataStorage(`${"9".repeat(30)}.${"9".repeat(24)}`, "PiB", "bit")).toMatchObject({ ok: true, rounded: false });
    expect(convertDataStorage("0.000000000000000000000001", "bit", "PiB")).toMatchObject({ ok: true, rounded: false });
    expect(prose).toContain("shown exactly, in full, without rounding or exponent notation");
    expect(prose).not.toContain("Rounded to 18 significant digits");
    expect(convertDataStorage("-1", "B", "B")).toMatchObject({ ok: false, code: "negative-value" });
    expect(convertDataStorage("0", "GB", "GiB")).toMatchObject({ ok: true, text: "0" });
    expect(prose).toContain("a negative amount is rejected and zero is accepted");
    expect(convertDataStorage("1".repeat(31), "GB", "GiB")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(convertDataStorage(`0.${"1".repeat(25)}`, "GB", "GiB")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("up to 30 digits before the decimal point and 24 after it");
    for (const rejected of ["1,000", "1 5", "1e3", "1 GB"]) expect(convertDataStorage(rejected, "GB", "GiB")).toMatchObject({ ok: false, code: "invalid-value" });
    expect(prose).toContain("exponents such as 1e3");
    const longResult = convertDataStorage("1", "bit", "PiB");
    expect(longResult.ok && longResult.text.split(".")[1].length).toBeGreaterThan(24);
    expect(convertDataStorage(longResult.ok ? longResult.text : "", "PiB", "bit")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("a very long result cannot always be entered again");
    for (const unsupported of ["bps", "Mbps", "EB", "EiB", "KB"]) expect(convertDataStorage("1", unsupported as "B", "B")).toMatchObject({ ok: false, code: "invalid-unit" });
    for (const scope of ["transfer rates such as bits per second", "download times", "exabyte units", "file-system allocation"]) expect(prose).toContain(scope);
    for (const source of ["(NIST) SP 330", "International Electrotechnical Commission (IEC)"]) expect(prose).toContain(source);
    expect(prose).not.toMatch(/Currency/);
});

it("labels the data storage converter controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(DataStorageConverterTool, { toolId: "data-storage-converter" })));
    const instruction = getToolGuide("data-storage-converter")!.instruction.join(" ");
    const label = [...host.querySelectorAll("label")].map(one => one.textContent!.trim());
    expect(label).toEqual(["Value", "From", "To"]);
    const button = [...host.querySelectorAll("button")].map(one => one.textContent!.trim());
    expect(button).toEqual(["Convert", "Swap units", "Reset"]);
    for (const name of [...label, ...button, "Copy result"]) expect(instruction).toContain(name);
});

it.each([
    ["1", "bar", "kpa", "100", false, "gives 100 kPa"],
    ["760", "torr", "atm", "1", false, "gives 1 atm"],
    ["1", "kpa", "pa", "1000", false, "1 kPa is 1000 Pa"],
    ["1", "mpa", "pa", "1000000", false, "1 MPa is 1000000 Pa"],
    ["1", "bar", "pa", "100000", false, "1 bar is exactly 100000 Pa"],
    ["1", "mbar", "pa", "100", false, "1 mbar is 100 Pa"],
    ["1", "atm", "pa", "101325", false, "exactly 101325 Pa"],
    ["1", "psi", "pa", "6894.75729316836134", true, "about 6894.75729316836134 Pa"],
    ["1", "psi", "kpa", "6.89475729316836134", true, "1 psi is about 6.89475729316836134 kPa"],
    ["1", "atm", "psi", "14.6959487755134487", true, "1 atm is about 14.6959487755134487 psi"],
] as const)("verifies the pressure guide example %s %s to %s through convertPressure", (raw, from, to, value, rounded, phrase) => {
    expect(convertPressure(raw, from, to)).toEqual({ ok: true, text: value, rounded });
    expect(proseOf("pressure-converter")).toContain(phrase);
});

it("verifies the pressure guide's absolute-pressure, Torr, rounding, scope and input claims through convertPressure", () => {
    const prose = proseOf("pressure-converter");
    expect(convertPressure("-1", "psi", "psi")).toMatchObject({ ok: false, code: "negative-value" });
    expect(convertPressure("0", "psi", "kpa")).toMatchObject({ ok: true, text: "0" });
    expect(prose).toContain("so it cannot be negative; zero is accepted.");
    expect(prose).toContain("does not add or subtract atmospheric pressure to switch between gauge and absolute readings");
    for (const unsupported of ["psig", "mmhg", "mmHg", "inhg"]) expect(convertPressure("1", unsupported as "psi", "pa")).toMatchObject({ ok: false, code: "invalid-unit" });
    expect(prose).toContain("gauge units such as psig");
    // 1 Torr is 101325/760 Pa, not the conventional millimetre of mercury of about 133.322387 Pa.
    expect(convertPressure("1", "torr", "pa")).toEqual({ ok: true, text: "133.322368421052632", rounded: true });
    expect(prose).toContain("Torr is not treated as the conventional millimetre of mercury (mmHg)");
    expect(convertPressure("1", "bar", "kpa")).toMatchObject({ ok: true, rounded: false });
    expect(prose).toContain("Rounded to 18 significant digits");
    expect(convertPressure("1".repeat(31), "psi", "kpa")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(convertPressure(`0.${"1".repeat(25)}`, "psi", "kpa")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("up to 30 digits before the decimal point and 24 after it");
    for (const rejected of ["1,000", "1 5", "1e3", "14.7 psi"]) expect(convertPressure(rejected, "psi", "kpa")).toMatchObject({ ok: false, code: "invalid-value" });
    expect(prose).toContain("exponents such as 1e3");
    expect(prose).toContain("National Institute of Standards and Technology (NIST) SP 811 and Handbook 44 and the BIPM SI Brochure");
    expect(prose).toContain("not saved, placed in the page address or sent to site analytics or diagnostics");
    expect(getToolGuide("pressure-converter")!.relatedToolId).toEqual(["weight-converter", "area-converter"]);
});

it("labels the pressure converter controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(PressureConverterTool, { toolId: "pressure-converter" })));
    const instruction = getToolGuide("pressure-converter")!.instruction.join(" ");
    const label = [...host.querySelectorAll("label")].map(one => one.textContent!.trim());
    expect(label).toEqual(["Value", "From", "To"]);
    const button = [...host.querySelectorAll("button")].map(one => one.textContent!.trim());
    expect(button).toEqual(["Convert", "Swap units", "Reset"]);
    for (const name of [...label, ...button, "Copy result"]) expect(instruction).toContain(name);
});

it.each([
    ["1", "kwh", "mj", "3.6", false, "gives 3.6 MJ"],
    ["1", "kcal-th", "j", "4184", false, "gives 4184 J"],
    ["-2", "kwh", "mj", "-7.2", false, "so -2 kWh gives -7.2 MJ"],
    ["1", "wh", "j", "3600", false, "1 Wh is exactly 3600 J"],
    ["1", "kwh", "j", "3600000", false, "1 kWh is exactly 3600000 J"],
    ["1", "cal-th", "j", "4.184", false, "cal (th), is exactly 4.184 J"],
    ["1000", "cal-th", "kcal-th", "1", false, "is 1000 of them, exactly 4184 J"],
    ["1", "btu-it", "j", "1055.05585262", false, "BTU (IT), is exactly 1055.05585262 J"],
    ["1", "kj", "j", "1000", false, "1 kJ is 1000 J"],
    ["1", "mj", "j", "1000000", false, "1 MJ is 1000000 J"],
    ["1", "j", "wh", "0.000277777777777777778", true, "1 J is about 0.000277777777777777778 Wh"],
    ["1", "kwh", "btu-it", "3412.14163312794192", true, "1 kWh is about 3412.14163312794192 BTU (IT)"],
] as const)("verifies the energy guide example %s %s to %s through convertEnergy", (raw, from, to, value, rounded, phrase) => {
    expect(convertEnergy(raw, from, to)).toEqual({ ok: true, text: value, rounded });
    expect(proseOf("energy-converter")).toContain(phrase);
});

it("verifies the energy guide's signed, variant, scope, rounding and input claims through convertEnergy", () => {
    const prose = proseOf("energy-converter");
    expect(convertEnergy("-1", "kwh", "kwh")).toEqual({ ok: true, text: "-1", rounded: false });
    expect(convertEnergy("-0", "kwh", "mj")).toEqual({ ok: true, text: "0", rounded: false });
    expect(prose).toContain("the sign is kept and never rejected");
    expect(prose).toContain("A value of -0 is shown as 0.");
    // 4.1868 × 453.59237 = 1899.100534716 J is exactly 9/5 BTU (IT), so the BTU is that product times 5/9.
    expect(convertEnergy("1899.100534716", "j", "btu-it")).toEqual({ ok: true, text: "1.8", rounded: false });
    expect(convertEnergy("9", "btu-it", "j")).toEqual({ ok: true, text: "9495.50267358", rounded: false });
    expect(prose).toContain("4.1868 J, the International Table calorie, times 453.59237, the grams in an international pound, times 5/9");
    for (const unsupported of ["cal", "kcal", "Cal", "btu", "BTU", "cal-it", "w", "kw", "hp"]) expect(convertEnergy("1", unsupported as "j", "j")).toMatchObject({ ok: false, code: "invalid-unit" });
    expect(prose).toContain("offers no unqualified calorie or BTU");
    expect(prose).toContain("The International Table calorie appears only in that definition and is not offered as a unit.");
    expect(prose).toContain("it does not convert watts or horsepower");
    expect(convertEnergy("1", "kwh", "mj")).toMatchObject({ ok: true, rounded: false });
    expect(prose).toContain("Rounded to 18 significant digits");
    expect(convertEnergy("1".repeat(31), "kwh", "mj")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(convertEnergy(`-0.${"1".repeat(25)}`, "kwh", "mj")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("up to 30 digits before the decimal point and 24 after it, with an optional + or - sign");
    for (const rejected of ["1,000", "1 5", "1e3", "3.6 MJ"]) expect(convertEnergy(rejected, "kwh", "mj")).toMatchObject({ ok: false, code: "invalid-value" });
    expect(prose).toContain("exponents such as 1e3");
    expect(prose).toContain("National Institute of Standards and Technology (NIST) SP 811 and Handbook 44 and the BIPM SI Brochure");
    expect(prose).toContain("not saved, placed in the page address or sent to site analytics or diagnostics");
    expect(getToolGuide("energy-converter")!.relatedToolId).toEqual(["percentage-calculator", "power-converter"]);
});

it("labels the energy converter controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(EnergyConverterTool, { toolId: "energy-converter" })));
    const instruction = getToolGuide("energy-converter")!.instruction.join(" ");
    const label = [...host.querySelectorAll("label")].map(one => one.textContent!.trim());
    expect(label).toEqual(["Value", "From", "To"]);
    const button = [...host.querySelectorAll("button")].map(one => one.textContent!.trim());
    expect(button).toEqual(["Convert", "Swap units", "Reset"]);
    for (const name of [...label, ...button, "Copy result"]) expect(instruction).toContain(name);
});

it.each([
    ["1", "mw", "kw", "1000", false, "1 with From Megawatts (MW) and To Kilowatts (kW) gives 1000 kW"],
    ["1", "hp-mech", "kw", "0.74569987158227022", false, "gives 0.74569987158227022 kW"],
    ["-5", "kw", "w", "-5000", false, "so -5 kW gives -5000 W"],
    ["1", "hp-mech", "w", "745.69987158227022", false, "1 mechanical horsepower is exactly 745.69987158227022 W"],
    ["1", "hp-metric", "w", "735.49875", false, "1 metric horsepower is exactly 735.49875 W"],
    ["1", "hp-mech", "hp-metric", "1.013869665424", false, "1 mechanical horsepower is exactly 1.013869665424 metric horsepower"],
    ["1", "w", "hp-mech", "0.00134102208959502793", true, "1 W is about 0.00134102208959502793 mechanical horsepower"],
    ["1", "w", "hp-metric", "0.00135962161730390432", true, "about 0.00135962161730390432 metric horsepower"],
] as const)("verifies the power guide example %s %s to %s through convertPower", (raw, from, to, value, rounded, phrase) => {
    expect(convertPower(raw, from, to)).toEqual({ ok: true, text: value, rounded });
    expect(proseOf("power-converter")).toContain(phrase);
});

it("verifies the power guide's signed, horsepower, scope, rounding and input claims through convertPower", () => {
    const prose = proseOf("power-converter");
    expect(convertPower("-1", "kw", "kw")).toEqual({ ok: true, text: "-1", rounded: false });
    expect(convertPower("-0", "kw", "w")).toEqual({ ok: true, text: "0", rounded: false });
    expect(prose).toContain("the sign is kept and never rejected");
    expect(prose).toContain("A value of -0 is shown as 0.");
    // 550 ft·lbf/s with the international foot and pound under standard gravity, and 75 kgf·m/s.
    expect(prose).toContain("550 foot pound-force per second");
    expect(prose).toContain("75 kilogram-force metre per second");
    expect(convertPower("550", "w", "hp-mech")).toMatchObject({ ok: true, rounded: true });
    // About 1.4%: 1.013869665424 - 1 rounds to 1.4 percent.
    expect(prose).toContain("differ by about 1.4%");
    for (const unsupported of ["hp", "horsepower", "hp-electric", "hp-boiler", "wh", "kwh", "j"]) expect(convertPower("1", unsupported as "w", "w")).toMatchObject({ ok: false, code: "invalid-unit" });
    expect(prose).toContain("electrical and boiler horsepower are not offered");
    // 746 W is not one mechanical horsepower.
    expect(convertPower("746", "w", "hp-mech")).not.toEqual({ ok: true, text: "1", rounded: false });
    expect(prose).toContain("it does not convert watts to watt-hours");
    expect(prose).toContain("Rounded to 18 significant digits");
    expect(convertPower("1".repeat(31), "kw", "w")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(convertPower(`-0.${"1".repeat(25)}`, "kw", "w")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("up to 30 digits before the decimal point and 24 after it, with an optional + or - sign");
    for (const rejected of ["1,000", "1 5", "1e3", "746 W"]) expect(convertPower(rejected, "kw", "w")).toMatchObject({ ok: false, code: "invalid-value" });
    expect(prose).toContain("exponents such as 1e3");
    expect(prose).toContain("OIML D 2, the National Institute of Standards and Technology (NIST) SP 811 and Handbook 44, and the BIPM SI Brochure");
    expect(prose).toContain("not saved, placed in the page address or sent to site analytics or diagnostics");
    expect(getToolGuide("power-converter")!.relatedToolId).toEqual(["energy-converter", "percentage-calculator"]);
});

it("labels the power converter controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(PowerConverterTool, { toolId: "power-converter" })));
    const instruction = getToolGuide("power-converter")!.instruction.join(" ");
    const label = [...host.querySelectorAll("label")].map(one => one.textContent!.trim());
    expect(label).toEqual(["Value", "From", "To"]);
    const button = [...host.querySelectorAll("button")].map(one => one.textContent!.trim());
    expect(button).toEqual(["Convert", "Swap units", "Reset"]);
    for (const name of [...label, ...button, "Copy result"]) expect(instruction).toContain(name);
});

it.each([
    ["10", "km-l", "l-100km", "10", false, "10 with From Kilometres per litre (km/L) and To Litres per 100 kilometres (L/100 km) gives 10 L/100 km"],
    ["30", "mpg-us", "l-100km", "7.84048611111111111", true, "gives about 7.840486 L/100 km, shown as 7.84048611111111111"],
    ["20", "km-l", "l-100km", "5", false, "20 km/L is 5 L/100 km"],
    ["5", "l-100km", "km-l", "20", false, "5 L/100 km is 20 km/L"],
    ["1", "mpg-us", "mpg-imp", "1.20094992550485493", true, "1 US mpg is about 1.20094992550485493 Imperial mpg"],
    ["1", "mpg-us", "l-100km", "235.214583333333333", true, "1 US mpg is about 235.214583333333333 L/100 km"],
] as const)("verifies the fuel economy guide example %s %s to %s through convertFuelEconomy", (raw, from, to, value, rounded, phrase) => {
    expect(convertFuelEconomy(raw, from, to)).toEqual({ ok: true, text: value, rounded });
    expect(proseOf("fuel-economy-converter")).toContain(phrase);
});

it("verifies the fuel economy guide's reciprocal, gallon, positivity, rounding and input claims through convertFuelEconomy", () => {
    const prose = proseOf("fuel-economy-converter");
    // Doubling miles per gallon halves litres per 100 kilometres: 30 US mpg is 112903/14400 and 60 US mpg is 112903/28800.
    expect(convertFuelEconomy("60", "mpg-us", "l-100km")).toEqual({ ok: true, text: "3.92024305555555556", rounded: true });
    expect(prose).toContain("Doubling miles per gallon halves litres per 100 kilometres.");
    expect(prose).toContain("L/100 km is 100 divided by km/L");
    expect(convertFuelEconomy("10", "l-100km", "km-l")).toEqual({ ok: true, text: "10", rounded: false });
    // 231 cubic inches of 0.0254 m is 3.785411784 L; 1 US mpg in km/L is 1.609344 / 3.785411784.
    expect(prose).toContain("The US liquid gallon is 231 cubic inches, with the inch exactly 0.0254 m, which is exactly 3.785411784 L.");
    expect(prose).toContain("The Imperial gallon is exactly 4.54609 L.");
    expect(prose).toContain("The international mile is exactly 1.609344 km.");
    expect(convertFuelEconomy("1.609344", "km-l", "mpg-us")).toEqual({ ok: true, text: "3.785411784", rounded: false });
    expect(convertFuelEconomy("1.609344", "km-l", "mpg-imp")).toEqual({ ok: true, text: "4.54609", rounded: false });
    expect(prose).toContain("UK Weights and Measures Act 1985");
    for (const rejected of ["0", "-0", "-30"]) {
        for (const unit of ["mpg-us", "km-l"] as const) expect(convertFuelEconomy(rejected, unit, unit)).toMatchObject({ ok: false, code: "non-positive-value" });
    }
    expect(prose).toContain("Every value must be greater than zero, even when From and To are the same unit.");
    expect(prose).toContain("not a claim that fuel use cannot be zero");
    expect(prose).toContain("Rounded to 18 significant digits");
    expect(convertFuelEconomy("830767497365572420564879412675.21536", "km-l", "l-100km")).toMatchObject({ ok: false, code: "result-out-of-range" });
    expect(prose).toContain("more than 100 decimal places is reported as outside the supported range");
    expect(convertFuelEconomy("1".repeat(31), "km-l", "mpg-us")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(convertFuelEconomy(`0.${"1".repeat(25)}`, "km-l", "mpg-us")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("up to 30 digits before the decimal point and 24 after it, with an optional + sign");
    for (const rejected of ["1,000", "1 5", "1e3", "30 mpg"]) expect(convertFuelEconomy(rejected, "mpg-us", "l-100km")).toMatchObject({ ok: false, code: "invalid-value" });
    for (const unsupported of ["mpg", "l-per-km", "kwh-100km"]) expect(convertFuelEconomy("1", unsupported as "km-l", "km-l")).toMatchObject({ ok: false, code: "invalid-unit" });
    expect(prose).toContain("exponents such as 1e3");
    expect(prose).toContain("National Institute of Standards and Technology (NIST) SP 811 and Handbook 44");
    expect(prose).toContain("not saved, placed in the page address or sent to site analytics or diagnostics");
    expect(getToolGuide("fuel-economy-converter")!.relatedToolId).toEqual(["speed-converter", "volume-converter"]);
});

it("labels the fuel economy converter controls exactly as the guide instructions name them", async () => {
    await act(async () => root.render(createElement(FuelEconomyConverterTool, { toolId: "fuel-economy-converter" })));
    const instruction = getToolGuide("fuel-economy-converter")!.instruction.join(" ");
    const label = [...host.querySelectorAll("label")].map(one => one.textContent!.trim());
    expect(label).toEqual(["Value", "From", "To"]);
    const button = [...host.querySelectorAll("button")].map(one => one.textContent!.trim());
    expect(button).toEqual(["Convert", "Swap units", "Reset"]);
    for (const name of [...label, ...button, "Copy result"]) expect(instruction).toContain(name);
});

const proseOf =(id: string) => getToolGuide(id)!.section.map(section => section.text).join(" ");
async function typeInto(element: HTMLTextAreaElement, value: string) {
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(element, value);
        element.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function pressButton(name: string) {
    await act(async () => { [...host.querySelectorAll("button")].find(button => button.textContent === name)!.click(); });
}

it("verifies the JSON Formatter guide example keeps every token exactly as written, unlike parse and re-serialize", async () => {
    await act(async () => root.render(createElement(JsonFormatterTool, { toolId: "json-formatter" })));
    const guide = getToolGuide("json-formatter")!;
    const output = () => host.querySelector<HTMLTextAreaElement>("#json-output")!.value;
    // The page shows short member tokens that can wrap on a phone; together they are exactly the document the tool is run on below.
    expect(proseOf("json-formatter")).toContain(JSON_GUIDE_MEMBER.join(", "));
    expect(JSON_GUIDE_EXAMPLE).toBe(`{${JSON_GUIDE_MEMBER.join(",")}}`);
    for (const member of JSON_GUIDE_MEMBER) expect(member.length, member).toBeLessThan(30);
    await typeInto(host.querySelector<HTMLTextAreaElement>("#json-input")!, JSON_GUIDE_EXAMPLE);
    await pressButton("Minify JSON");
    expect(output()).toBe(JSON_GUIDE_EXAMPLE);
    await pressButton("Format JSON");
    expect(output().split("\n")).toEqual(["{", `  "id": 12345678901234567890,`, `  "n": 1.50E+2,`, String.raw`  "s": "\u00e9",`, `  "s": 2`, "}"]);
    expect(formatJson(JSON_GUIDE_EXAMPLE)).toEqual({ ok: true, output: output() });
    expect(minifyJson(output())).toEqual({ ok: true, output: JSON_GUIDE_EXAMPLE });
    // A JavaScript parse and re-serialize would have changed all four tokens, which is what the guide says this tool avoids.
    expect(JSON.stringify(JSON.parse(JSON_GUIDE_EXAMPLE))).not.toBe(JSON_GUIDE_EXAMPLE);
    expect(JSON.stringify(JSON.parse(JSON_GUIDE_EXAMPLE))).toBe(`{"id":12345678901234567000,"n":150,"s":2}`);
    const prose = proseOf("json-formatter");
    for (const token of ["12345678901234567890", "1.50E+2", String.raw`\u00e9`, `repeated "s" member name`]) expect(prose).toContain(token);
    for (const label of ["Format JSON", "Minify JSON", "Copy result"]) {
        expect(guide.instruction.join(" ")).toContain(label);
        expect([...host.querySelectorAll("button")].map(button => button.textContent)).toContain(label);
    }
});

it("verifies the JSON Formatter guide error example at its stated line and column", () => {
    const result = formatJson(`{"a":1,}`);
    expect(result).toMatchObject({ ok: false, error: { code: "trailing-comma", message: "Trailing commas are not allowed.", line: 1, column: 8 } });
    expect(minifyJson(`{"a":1}`)).toEqual({ ok: true, output: `{"a":1}` });
    const prose = proseOf("json-formatter");
    expect(prose).toContain("Trailing commas are not allowed.");
    expect(prose).toContain("line 1, column 8");
    expect(prose).toContain(`{"a":1,}`);
});

it.each([
    ["Don’t", { Words: "1", Characters: "5", "Characters excluding whitespace": "5", Lines: "1" }],
    [COUNTER_GUIDE_DECOMPOSED, { Words: "1", Characters: "1", "Characters excluding whitespace": "1", Lines: "1" }],
    [COUNTER_GUIDE_FAMILY, { Words: "0", Characters: "1", "Characters excluding whitespace": "1", Lines: "1" }],
    [`Hello world${"\n"}`, { Words: "2", Characters: "12", "Characters excluding whitespace": "10", Lines: "2" }],
])("verifies the Word and Character Counter guide example %j through the real component", async (text, expected) => {
    await act(async () => root.render(createElement(WordCharacterCounterTool, { toolId: "word-character-counter" })));
    await typeInto(host.querySelector<HTMLTextAreaElement>("#counter-input")!, text);
    const shown = Object.fromEntries([...host.querySelectorAll("dt")].map(term => [term.textContent, term.nextElementSibling!.textContent]));
    expect(shown).toEqual(expected);
    expect(measureText(text)).toMatchObject({ ok: true, metric: { wordCount: Number(expected.Words), characterCount: Number(expected.Characters), lineCount: Number(expected.Lines) } });
});

it("states the Word and Character Counter worked example in the same terms the tool counts", async () => {
    const prose = proseOf("word-character-counter");
    for (const text of ["Don’t is 1 word and 5 characters", COUNTER_GUIDE_DECOMPOSED, COUNTER_GUIDE_FAMILY, "is 1 character but 0 words", "2 words, 12 characters, 10 characters excluding whitespace and 2 lines", "trailing line break starts a second, empty line"]) expect(prose).toContain(text);
    expect(COUNTER_GUIDE_DECOMPOSED).toHaveLength(2);
    expect(COUNTER_GUIDE_FAMILY.split("\u200D")).toHaveLength(3);
    await act(async () => root.render(createElement(WordCharacterCounterTool, { toolId: "word-character-counter" })));
    expect([...host.querySelectorAll("label")].map(label => label.textContent!.trim())).toEqual(["Text"]);
    expect([...host.querySelectorAll("dt")].map(term => term.textContent)).toEqual(["Words", "Characters", "Characters excluding whitespace", "Lines"]);
});

it("verifies the QR Code Generator guide example decodes, with an independent reader, to exactly the entered text", () => {
    const result = generateQrRaster(QR_GUIDE_EXAMPLE);
    if (!result.ok) throw new Error(result.error.message);
    expect([result.raster.width, result.raster.height]).toEqual([512, 512]);
    expect(jsQR(result.raster.data, result.raster.width, result.raster.height)?.data).toBe(QR_GUIDE_EXAMPLE);
    // The recovery advice rests on these facts: the text is encoded as typed, and a stray space is part of the payload.
    const spaced = generateQrRaster(`${QR_GUIDE_EXAMPLE} `);
    if (!spaced.ok) throw new Error(spaced.error.message);
    expect(jsQR(spaced.raster.data, spaced.raster.width, spaced.raster.height)?.data).toBe(`${QR_GUIDE_EXAMPLE} `);
    const prose = proseOf("qr-code-generator");
    for (const text of [QR_GUIDE_EXAMPLE, "512 × 512 pixel PNG", "stray space", "encoded exactly as entered"]) expect(prose).toContain(text);
});

it("verifies the QR Code Generator size limit, its error message and its controls", async () => {
    expect(generateQrRaster("x".repeat(QR_MAX_PAYLOAD_BYTES)).ok).toBe(true);
    expect(generateQrRaster("x".repeat(QR_MAX_PAYLOAD_BYTES + 1))).toEqual({ ok: false, error: { code: "input-too-large", message: "QR code text must be 2,048 UTF-8 bytes or less." } });
    expect(proseOf("qr-code-generator")).toContain("QR code text must be 2,048 UTF-8 bytes or less.");
    await act(async () => root.render(createElement(QrCodeGeneratorTool, { toolId: "qr-code-generator" })));
    const guide = getToolGuide("qr-code-generator")!;
    expect([...host.querySelectorAll("label")].map(label => label.textContent!.trim())).toEqual(["Text or URL"]);
    const buttons = [...host.querySelectorAll("button")].map(button => button.textContent);
    for (const label of ["Generate QR code", "Reset"]) { expect(buttons).toContain(label); expect(guide.instruction.join(" ")).toContain(label); }
    expect(guide.instruction.join(" ")).toContain("Download PNG");
});

it.each([
    ["360", "deg", "turn", "1", false, "360 with From Degrees (°) and To Turns (turn) gives 1 turn"],
    ["1", "deg", "arcsec", "3600", false, "1 with From Degrees (°) and To Arcseconds (arcsec) gives 3600 arcsec"],
    ["360", "deg", "gon", "400", false, "360 degrees = 400 gon"],
    ["1", "gon", "turn", "0.0025", false, "1 gon is 0.0025 turn"],
    ["1", "gon", "deg", "0.9", false, "a gradian is exactly 0.9 degree"],
    ["-720", "deg", "turn", "-2", false, "-720 degrees gives -2 turns"],
    ["720", "deg", "turn", "2", false, "720 degrees gives 2 turns"],
    ["450", "deg", "deg", "450", false, "450 degrees stays 450 degrees"],
    ["1", "deg", "turn", "0.00277777777777777778", true, "1 degree is about 0.00277777777777777778 turn"],
    ["180", "deg", "rad", "3.14159265358979324", true, "180 degrees is approximately 3.14159265358979324 rad"],
    ["1", "rad", "deg", "57.2957795130823209", true, "1 rad is approximately 57.2957795130823209 degrees"],
] as const)("verifies the angle guide example %s %s to %s through convertAngle", (raw, from, to, value, rounded, phrase) => {
    expect(convertAngle(raw, from, to)).toEqual({ ok: true, text: value, rounded });
    expect(proseOf("angle-converter")).toContain(phrase);
});

it("verifies the angle guide's exactness, approximation, notation and input claims through convertAngle", () => {
    const prose = proseOf("angle-converter");
    // Zero is exact for every pair and a same-unit request, radians included, returns the number unchanged.
    for (const from of ["deg", "rad", "gon", "turn", "arcmin", "arcsec"] as const) {
        expect(convertAngle("0", from, "rad")).toEqual({ ok: true, text: "0", rounded: false });
        expect(convertAngle("-12.5", from, from)).toEqual({ ok: true, text: "-12.5", rounded: false });
    }
    expect(convertAngle("-0", "rad", "deg")).toEqual({ ok: true, text: "0", rounded: false });
    expect(prose).toContain("Zero is exact for every pair of units");
    expect(prose).toContain("including radians to radians, returns your number unchanged");
    // Nonzero radian conversions are labelled approximate; the stored enclosure is not claimed to be π.
    expect(convertAngle("90", "deg", "rad")).toMatchObject({ ok: true, rounded: true });
    expect(prose).toContain("the stored value is not π itself");
    expect(prose).toContain("Approximate result, rounded to 18 significant digits");
    expect(prose).toContain("could not be determined at the supported precision instead of guessing");
    expect(prose).toContain("Numerical precision does not make the original measurement more accurate");
    // Unsupported notation is rejected rather than interpreted.
    for (const rejected of ["pi", "2pi", "180°", "10°30′", "10 30", "1e3", "1,000"]) expect(convertAngle(rejected, "deg", "rad")).toMatchObject({ ok: false, code: "invalid-value" });
    expect(prose).toContain("does not read degrees-minutes-seconds notation");
    expect(convertAngle("1".repeat(31), "deg", "rad")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(convertAngle(`-0.${"1".repeat(25)}`, "deg", "rad")).toMatchObject({ ok: false, code: "input-out-of-range" });
    expect(prose).toContain("up to 30 digits before the decimal point and 24 after it");
    expect(getToolGuide("angle-converter")!.relatedToolId).toEqual(["area-converter", "calculator"]);
});
