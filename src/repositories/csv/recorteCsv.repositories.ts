
import fs from "fs";
import iconv from "iconv-lite";

import { ISAnalysisDTO } from "@models/handleIntimationsReport/handleIntimationsReport.models";
import { ValidationError } from "@models/errors";
import { parseDiaryDate } from "@mappers/diaryRecordToISAnalysis.mapper";
import { sanitizeProcessNumber } from "@helpers/sanitizeProcessNumber.helpers";

function readCsvText(filePath: string): string {
    const buffer = fs.readFileSync(filePath);

    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
        return iconv.decode(buffer, "windows-1252");
    }
}

function parseCsvRows(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [], value = "", quoted = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];

        if (char === '"') {
            if (quoted && text[i + 1] === '"') {
                value += '"';
                i++;
            } else if (quoted || !value.length) {
                quoted = !quoted;
            } else {
                value += char;
            }
        } else if (char === ";" && !quoted) {
            row.push(value);
            value = "";
        } else if ((char === "\r" || char === "\n") && !quoted) {
            if (char === "\r" && text[i + 1] === "\n") i++;
            row.push(value);
            if (row.some(cell => cell.trim())) rows.push(row);
            row = [];
            value = "";
        } else {
            value += char;
        }
    }

    if (quoted) throw new ValidationError("CSV inválido: aspas não fechadas.");

    if (value.length || row.length) {
        row.push(value);
        if (row.some(cell => cell.trim())) rows.push(row);
    }

    return rows;
}

function normalizeHeader(value: string): string {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

export function readRecorteCsvFile(filePath: string): ISAnalysisDTO[] {
    const rows = parseCsvRows(readCsvText(filePath));
    const required = ["CODIGO WEBJUR", "DATA DISP", "DATA PUBLIC", "NRO. PROCESSO"];

    const headerIndex = rows.findIndex(row => required.every(key =>
        row.some(cell => normalizeHeader(cell) === key)
    ));

    if (headerIndex < 0) {
        throw new ValidationError("Cabeçalho de publicações não encontrado no CSV.");
    }

    const headers = rows[headerIndex].map((value, index) =>
        value.trim() || (index === 11 ? "CONTEÚDO" : `COLUNA_${index + 1}`)
    );

    const dataRows = rows.slice(headerIndex + 1).filter(row =>
        !normalizeHeader(row[0] ?? "").startsWith("TOTAL DE PUBLICACOES")
    );

    return dataRows.map((row, index): ISAnalysisDTO => {
        const original = Object.fromEntries(headers.map((key, i) => [key, row[i]?.trim() ?? ""])) as Record<string, string>;
        const caseNumber = sanitizeProcessNumber(original["NRO. PROCESSO"]);
        const availabilityDate = parseDiaryDate(original["DATA DISP"]);
        const publicationDate = parseDiaryDate(original["DATA PUBLIC"]);

        if (!/^\d+$/.test(original["CÓDIGO WEBJUR"] ?? "")) {
            throw new ValidationError(`Registro ${index + 1}: código WEBJUR inválido.`);
        }

        if (!caseNumber || !availabilityDate.isValid() || !publicationDate.isValid()) {
            throw new ValidationError(`Registro ${index + 1}: processo ou data inválida.`);
        }

        return {
            availability_date: availabilityDate,
            publication_date: publicationDate,
            case_number: caseNumber,
            related_case_number: "",
            description: original["PUBLICAÇÃO"] ?? "",
            internal_deadline: "",
            fatal_deadline: "",
            time: "",
            expert_or_defendant: "",
            local_adress: original["LOCAL"] ?? "",
            executor: "",
            separate_task: "",
            justification: "",
            paragraph: original["CONTEÚDO"] ?? "",
            validateMode: "RECORTE",
            objectRecorte: original
        };
    });
}
