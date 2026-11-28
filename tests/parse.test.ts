import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseCsvText, parseFile, parseXlsxBuffer, MAX_FILE_BYTES } from "@/lib/data/parse";
import { AppError } from "@/lib/utils/errors";
import { demoDataset } from "./helpers";

const fakeFile = (name: string, content: string | ArrayBuffer, size?: number) => ({
  name,
  size: size ?? (typeof content === "string" ? content.length : content.byteLength),
  text: async () => (typeof content === "string" ? content : ""),
  arrayBuffer: async () => (typeof content === "string" ? new TextEncoder().encode(content).buffer : content),
});

describe("CSV parsing", () => {
  it("parses headers, rows, and detects columns", () => {
    const ds = parseCsvText("Name,Email,Company\nAnn Lee,ann@x.example,Acme\n,,\nBob,bob@x.example,");
    expect(ds.columns).toEqual(["Name", "Email", "Company"]);
    expect(ds.rows).toHaveLength(2); // blank row dropped
    expect(ds.columnMap.email).toBe("Email");
    expect(ds.rows[1].Company).toBe(""); // missing value preserved as empty
  });
  it("handles BOM, quotes and duplicate headers", () => {
    const ds = parseCsvText('﻿Name,Name\n"Lee, Ann",x');
    expect(ds.columns).toEqual(["Name", "Name (2)"]);
    expect(ds.rows[0].Name).toBe("Lee, Ann");
  });
  it("rejects empty and header-only files", () => {
    expect(() => parseCsvText("")).toThrow(AppError);
    expect(() => parseCsvText("a,b,c\n")).toThrow(/empty/i);
  });
  it("loads the demo dataset", () => {
    const ds = demoDataset();
    expect(ds.rows.length).toBeGreaterThanOrEqual(100);
    expect(ds.columnMap.email).toBe("Email");
    expect(ds.columnMap.name).toBe("Contact Name");
    expect(ds.columnMap.size).toBe("Company Size");
  });
});

describe("file validation", () => {
  it("rejects unsupported types", async () => {
    await expect(parseFile(fakeFile("x.exe", "a"))).rejects.toMatchObject({ code: "UNSUPPORTED_FORMAT" });
  });
  it("rejects oversized and empty files", async () => {
    await expect(parseFile(fakeFile("x.csv", "a,b\n1,2", MAX_FILE_BYTES + 1))).rejects.toMatchObject({ code: "INVALID_FILE" });
    await expect(parseFile(fakeFile("x.csv", "", 0))).rejects.toMatchObject({ code: "EMPTY_DATASET" });
  });
  it("rejects corrupt xlsx without leaking internals", async () => {
    const bad = new TextEncoder().encode("not a real workbook").buffer;
    await expect(parseFile(fakeFile("x.xlsx", bad))).rejects.toBeInstanceOf(AppError);
  });
  it("parses xlsx", () => {
    const ws = XLSX.utils.aoa_to_sheet([["Name", "Email"], ["Ann", "ann@x.example"]]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "S");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const ds = parseXlsxBuffer(buf, "t.xlsx");
    expect(ds.rows[0].Email).toBe("ann@x.example");
    expect(ds.fileType).toBe("xlsx");
  });
});
