import { CellObject } from "xlsx-js-style";
import { excelDateToJsDate } from "@utils/date/excelDateToJsDate.utils";
import { reportCellStyle } from "@constants/reportCellStyle.constants";
import { iValidationReport } from "@models/validations";
import { parseDiaryDate } from "@mappers/diaryRecordToISAnalysis.mapper";

type RecorteObject = Record<string, any>;

const DATE_COLUMNS = ["DATA DISP", "DATA PUBLIC"];

export function buildRecorteHeaderRow(objectRecorte: RecorteObject): CellObject[] {
  return Object.keys(objectRecorte).map(key => ({
    v: key,
    t: "s",
    s: reportCellStyle.title
  }));
}

export function mapValidationReportToRecorteRow(
  validationReport: iValidationReport
): CellObject[] {
  const objectRecorte = validationReport.objectRecorte as RecorteObject;

  return Object.keys(objectRecorte).reduce((previous, current) => {
    const isDateColumn = DATE_COLUMNS.includes(current);

    const value = getRecorteCellValue(objectRecorte, current, isDateColumn);

    previous.push({
      v: value,
      t: isDateColumn ? "d" : "s",
      s: validationReport.isRegistered
        ? reportCellStyle.success
        : reportCellStyle.fail
    });

    return previous;
  }, [] as CellObject[]);
}

function getRecorteCellValue(objectRecorte: RecorteObject, key: string, isDateColumn: boolean): string {
    const rawValue = objectRecorte[key];
    if (!isDateColumn) return String(rawValue ?? "");

    const raw = String(rawValue ?? "").trim();
    const date = /^\d{4,6}(?:\.\d+)?$/.test(raw) ? excelDateToJsDate(raw) : parseDiaryDate(raw);

    if (!date.isValid()) return raw;

    return date.tz().hour(0).minute(0).second(28).millisecond(0).format("YYYY-MM-DD HH:mm:ss");
}