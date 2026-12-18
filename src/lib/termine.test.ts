import { describe, expect, it } from "vitest";
import { demoTermine, kalenderDatei, losgehzeit } from "./termine";

describe("Kalender und Weg", () => {
  it("rundet die Wegzeit auf und berücksichtigt den gewählten Puffer", () => {
    const termin = new Date("2026-12-11T09:00:00Z");
    expect(losgehzeit(termin, 1049.6, 20).toISOString()).toBe("2026-12-11T08:22:00.000Z");
    expect(losgehzeit(termin, 61, 10).toISOString()).toBe("2026-12-11T08:48:00.000Z");
  });

  it("exportiert den gewählten Vorlauf und die Losgehzeit als Alarme", () => {
    const t = demoTermine().find((x) => x.art === "treffen")!;
    expect(kalenderDatei({ ...t, erinnerungTage: 2 }).match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(kalenderDatei({ ...t, erinnerungTage: 0 }).match(/BEGIN:VALARM/g)).toHaveLength(1);
    expect(kalenderDatei(t)).toContain("SUMMARY:[Demo]");
  });

  it("faltet lange UTF-8-Zeilen und maskiert Zeilenumbrüche im Titel", () => {
    const t = { ...demoTermine()[0], titel: `${"ä".repeat(90)}\nATTENDEE:abc` };
    const exportiert = kalenderDatei(t);
    expect(exportiert.split("\r\n").every((zeile) => new TextEncoder().encode(zeile).length <= 75)).toBe(true);
    expect(exportiert.replace(/\r\n /g, "")).toContain(`SUMMARY:[Demo] ${"ä".repeat(90)}\\nATTENDEE:abc\r\n`);
  });
});
