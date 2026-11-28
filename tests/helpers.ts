import { readFileSync } from "node:fs";
import path from "node:path";
import { parseCsvText } from "@/lib/data/parse";

export const demoCsv = () => readFileSync(path.resolve(__dirname, "../public/demo/sample-leads.csv"), "utf8");
export const demoDataset = () => parseCsvText(demoCsv(), "sample-leads.csv");
