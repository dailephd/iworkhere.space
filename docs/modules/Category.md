# Module: Category

## Contract

`src/module/tool/category.ts` is the single runtime owner of canonical tool
category definitions. It is a static, explicit module: no reflection, no dynamic
registration, no auto-discovery.

It owns, for every category:

- `id`;
- page `title`;
- page `description`;
- canonical order (the order of the `as const` definition list).

Canonical order: `document, text, math, converter, time, image, developer`. This
preserves the prior observable order, with the post-release converter migration
occupying the former everyday position; `developer` is last. Reordering is a product decision
outside this module's change scope.

Exports (names fixed by the implementation and covered by tests):

- the canonical definition list (typed `as const`);
- `ToolCategory` — derived as the union of the definition `id` values and
  re-exported by `src/module/tool/type.ts`;
- `isToolCategory(value: string): value is ToolCategory`;
- a definition lookup by id;
- `getToolCategoryLabel(category: ToolCategory): string`, an identity-only query
  for navigation, home chips/headings and breadcrumbs. It returns the canonical
  title Converters for converter; existing short labels remain capitalized ids.

The original v0.4 decision moved six titles/descriptions verbatim from route-local
switches. The new post-release migration changes only everyday to converter,
titled "Converters", description "Convert length and weight between units.". `developer`: title "Developer Tool", description "Format, validate,
transform, and inspect developer data."

## Boundaries

- The registry (`registry.ts`) remains the authority for registered tools and
  therefore for which categories are populated. This module never lists tools.
- `getAvailableCategory()` (`metadata.ts`) intersects registry population with
  this module's order. It is not an identity source.
- The category route consumes this module and holds no category list.
- Nav, home chips and breadcrumb labels use getToolCategoryLabel from this
  owner; no second identity list is introduced.
- Category colors are theme tokens (`src/style/theme.css`, DESIGN.md).
- `category.ts` imports nothing from the registry, routes or components, so no
  runtime import cycle exists with `type.ts` (type-only re-export).

## Tests

Unique ids; non-empty title/description for every definition; unchanged legacy
titles/descriptions and migrated converter label; pinned canonical order; `developer` valid, unknown invalid;
every registered tool category canonical; unpopulated canonical category omitted
from `getAvailableCategory()`.

## Guidance (v0.4.3 Batch 3)

Every definition also owns typed, authored visitor guidance in the same entry (no second data array, no route-local mapping):

- `guidance.task` - the concrete task or use case;
- `guidance.choice` - `{ toolId, when }` entries stating when to choose each registered tool;
- `guidance.limitation` - a meaningful unsupported operation or boundary.

`ToolCategoryChoice.toolId` is a plain string so this module still imports nothing from the registry. `category.test.ts` proves each `toolId` resolves to a registered tool of the same category, that every registered tool of the category has a choice, and that task and limitation text is distinct per category and does not advertise unsupported capabilities. The category route renders it as Choosing a tool (task, tool choices as text, "Keep in mind" limitation) between the category identity and the registry-derived tool grid, with no links inside the guidance.

Description corrections: Text is now "Create URL slugs, extract text from HTML, and count words and characters." (the old text named code formatting that no Text tool provides) and Time is now "Add and subtract time values in HH:MM format." (the old text named time zones and calendars that the only Time tool does not provide). Ids, canonical order and titles are unchanged.

Math stays an indexable one-tool category under the existing shared indexing policy, with guidance stating its real limit (ordinary JavaScript numbers). v0.6.0 B1 makes Time a two-tool category: description "Add or subtract durations and convert Unix timestamps and dates.", choices for Time Arithmetic and Timestamp / Date Converter, and the limitation "Time Arithmetic handles durations only. Timestamp conversion requires explicit units and offsets; named-zone wall-clock input and leap seconds are unsupported." It claims no time zone conversion, calendar or age tool. v0.6.0 B2 makes Time a final three-tool category: description "Add or subtract durations, convert Unix timestamps and dates, and calculate calendar age.", task "Choose a tool for durations, timestamps and dates, or age and birthdays.", a third choice for Age Calculator ("Calculate calendar age and the next birthday on a chosen reference date.") and the limitation sentence "Age uses Gregorian calendar dates and the stated leap-day convention." appended. It still claims no time zone conversion.

v0.6.0 B3 makes Math a final two-tool category (Calculator, then Percentage Calculator): description "Evaluate arithmetic expressions and calculate percentages.", task "Choose a calculator for arithmetic or percentage calculations.", choices `calculator` ("Evaluate expressions with addition, subtraction, multiplication, division and parentheses.") and `percentage-calculator` ("Calculate a percentage, change, adjustment or difference using explicit inputs."), and the limitation "The general Calculator uses JavaScript numbers; Percentage Calculator uses bounded exact decimal arithmetic with rounded display when needed. These tools are not general symbolic or arbitrary-precision calculators." The earlier one-tool Math statement above is historical; Math no longer renders the one-tool "Before you use it" layout. Time and the canonical category order are unchanged.

v0.7.0 B1 makes Converters a three-tool category (Length, Weight, then Temperature): description "Convert length, weight and temperature between units.", a task sentence naming all three measurements, a third choice for `temperature-converter` ("You have a temperature in Celsius, Fahrenheit or Kelvin."), and the limitation "Only length, weight and temperature are covered; there is no currency, volume or area conversion. Length and weight results are rounded to at most six decimal places using ordinary numbers; temperature uses exact arithmetic. No result establishes the accuracy of a measurement." The category id, title, order and route are unchanged. Earlier two-tool converter wording in this document is historical.

v0.7.0 B2 makes Converters a five-tool category (Length, Weight, Temperature, Volume, Area): description "Convert length, weight, temperature, volume and area between units.", a task sentence adding a volume (litres to US liquid gallons) and an area (square metres to square feet), choices for `volume-converter` ("You have a volume in mL, L, m³, cm³, or US liquid or Imperial fluid ounces, pints, quarts or gallons.") and `area-converter` ("You have an area in mm², cm², m², km², hectares, in², ft², yd², international acres or mi²."), and the limitation "Only length, weight, temperature, volume and area are covered; there is no currency conversion, no dry or cup measures and no US survey units. Length and weight results are rounded to at most six decimal places using ordinary numbers; temperature, volume and area use exact arithmetic. No result establishes the accuracy of a measurement." The B1 three-tool wording above is historical.

v0.7.0 B3 makes Converters a six-tool category by adding Speed: description "Convert length, weight, temperature, volume, area and speed between units.", a task sentence that ends "…an area such as square metres to square feet, or a speed such as kilometres per hour to miles per hour.", a `speed-converter` choice ("You have a speed in m/s, km/h, mph, ft/s or knots.") and the limitation "Only length, weight, temperature, volume, area and speed are covered; there is no currency conversion, no dry or cup measures, no US survey units and no Mach numbers, pace or fuel economy. Length and weight results are rounded to at most six decimal places using ordinary numbers; temperature, volume, area and speed use exact arithmetic. No result establishes the accuracy of a measurement." The B2 five-tool wording above is historical.

v0.7.0 B4 makes Converters a seven-tool category by adding Data Storage: description "Convert length, weight, temperature, volume, area, speed and data storage between units.", a task sentence that ends "…a speed such as kilometres per hour to miles per hour, or a data storage amount such as gigabytes to gibibytes.", a `data-storage-converter` choice ("You have a data storage amount in bits, bytes, decimal kB, MB, GB, TB or PB, or binary KiB, MiB, GiB, TiB or PiB.") and the limitation "Only length, weight, temperature, volume, area, speed and data storage are covered; there is no currency conversion, no dry or cup measures, no US survey units, no Mach numbers, pace or fuel economy, and no data transfer rates or transfer times. Length and weight results are rounded to at most six decimal places using ordinary numbers; temperature, volume, area, speed and data storage use exact arithmetic. No result establishes the accuracy of a measurement." The B3 six-tool wording above is historical.

v0.8.0 makes Converters a twelve-tool category by adding Pressure, Energy, Power, Fuel Economy and Angle, in that order: description "Convert length, weight, temperature, volume, area, speed, data storage, pressure, energy, power, fuel economy and angles between units.", a task sentence naming each quantity and one choice per tool. The limitation lists the covered quantities and the remaining exclusions (including currency, gauge pressure, electrical and boiler horsepower, conversion between power and energy, and trip, cost or emissions calculations). It separates four result regimes: Length and Weight round to at most six decimal places using ordinary numbers; the other converters, including angle conversions that do not cross between radians and other units, use exact rational arithmetic, exact when the expansion ends and otherwise rounded to 18 significant digits, with a result too long to display reported as out of range; Fuel Economy converts reciprocally; and conversions between radians and other units are approximate, except that zero stays exactly zero.
