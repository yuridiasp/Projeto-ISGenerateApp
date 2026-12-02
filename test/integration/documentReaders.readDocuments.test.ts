import path from "path"
import { execFileSync } from "child_process"
import { beforeAll, describe, expect, it } from "@jest/globals"

import { dayjsConfig } from "../../src/config/dayjsConfig.config"
import { getDocFromWord, readWordFile } from "../../src/repositories/word/wordISFile.repositories"
import { readExcelFile } from "../../src/repositories/xlsx/excelISFile.repositories"
import { extractPdfDiaryMetadata, normalizePdfDiaryText } from "../../src/helpers/pdfDiaryText.helpers"
import { parsePdfDiaryRecords } from "../../src/services/pdfDiaryParser/pdfDiaryParser.services"
import { parseWordDiaryRecords } from "../../src/services/diaryParser/wordDiaryParser.services"
import { normalizeDiaryText } from "../../src/helpers/diaryText.helpers"
import { readRecorteCsvFile } from "../../src/repositories/csv/recorteCsv.repositories"

function docPath(fileName: string) {
  return path.resolve(__dirname, "..", "..", "doc", fileName)
}

type readMode = 'PDF' | 'DOCX'

function extractTextWithProjectReader(fileName: string, mode: readMode) {
  const root = path.resolve(__dirname, "..", "..")
  const filePath = docPath(fileName)
  const fileData = {
    filePath,
    fileName: path.basename(filePath)
  }
  const tsxCli = path.join(root, "node_modules", "tsx", "dist", "cli.mjs")
  const script = mode === 'PDF' as readMode ? `
    import { extractRawTextFromPdf } from "./src/infrastructure/pdfParse/pdfParse.infrastructure.ts";

    (async () => {
      const text = await extractRawTextFromPdf(${JSON.stringify(fileData)});
      process.stdout.write(JSON.stringify({ text }));
    })().catch(error => {
      console.error(error);
      process.exit(1);
    });
  ` : `
    import { extractRawTextFromDocx } from "./src/infrastructure/mammoth/mammoth.infrastructure.ts";

    (async () => {
      const text = await extractRawTextFromDocx(${JSON.stringify(fileData)});
      process.stdout.write(JSON.stringify({ text }));
    })().catch(error => {
      console.error(error);
      process.exit(1);
    });
  `

  const output = execFileSync(process.execPath, [tsxCli, "-e", script], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024
  })

  return JSON.parse(output).text as string
}

describe("leitura de documentos reais da pasta doc", () => {
  beforeAll(() => {
    dayjsConfig()
  })

  it("le e estrutura intimacoes de um DOCX de IS", async () => {
    const records = await readWordFile(docPath("PREV30092025.docx"), "PREV30092025")

    expect(records.length).toBeGreaterThan(0)
    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          case_number: expect.stringMatching(/^\d{12,20}$/),
          description: expect.any(String),
          internal_deadline: expect.stringMatching(/^\d{2}\/\d{2}\/\d{4}$/),
          fatal_deadline: expect.stringMatching(/^\d{2}\/\d{2}\/\d{4}$/),
          executor: expect.any(String),
          paragraph: expect.any(String)
        })
      ])
    )
    expect(records.every(record => record.publication_date?.isValid())).toBe(true)
  })

  it("abre um DOC antigo salvo como HTML do Word", async () => {
    const dom = await getDocFromWord(docPath("47.doc"), "47")

    expect(dom.window.document.querySelectorAll("body table").length).toBeGreaterThan(0)
    expect(dom.window.document.body.textContent).toContain("Data")
  })

  it("le planilha do Recorte Digital e preserva a linha original", () => {
    const records = readExcelFile(docPath("RECORTE DIGITAL_BA-GO-DF - DISP 01-10-2025.xlsx"))

    expect(records.length).toBeGreaterThan(0)
    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          case_number: expect.stringMatching(/^\d+$/),
          publication_date: expect.any(Object),
          availability_date: expect.any(Object),
          validateMode: "RECORTE",
          objectRecorte: expect.objectContaining({
            "NRO. PROCESSO": expect.any(String)
          })
        })
      ])
    )
  })

  it("extrai registros de um PDF SERDIJUL", async () => {
    const rawText = extractTextWithProjectReader("SERIJDUL TRT20 01062026.pdf", "PDF")
    const metadata = extractPdfDiaryMetadata(rawText)
    const records = parsePdfDiaryRecords(normalizePdfDiaryText(rawText), metadata)

    expect(records.length).toBeGreaterThan(0)
    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          layout: "SERDIJUL",
          processo: expect.stringMatching(/^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/),
          orgao: expect.any(String),
          dataDisponibilizacao: expect.any(String),
          conteudo: expect.any(String)
        })
      ])
    )
  }, 30000)

  it("extrai registros de um PDF IS", async () => {
    const rawText = extractTextWithProjectReader("IS JFSE 08052026.pdf", "PDF")
    const metadata = extractPdfDiaryMetadata(rawText)
    const records = parsePdfDiaryRecords(normalizePdfDiaryText(rawText), metadata)

    expect(records.length).toBeGreaterThan(0)
    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          layout: "DEFAULT",
          processo: expect.stringMatching(/^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/),
          orgao: expect.any(String),
          dataDisponibilizacao: expect.any(String),
          conteudo: expect.any(String)
        })
      ])
    )
  }, 30000)

  it("extrai registros de um DOCX IS", async () => {
    const rawText = extractTextWithProjectReader("TRT30092025 - Cadastrados.docx", "DOCX")
    const records = parseWordDiaryRecords(normalizeDiaryText(rawText))
    expect(records.length).toBeGreaterThan(0)
    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          layout: "WORD_CADASTRADO",
          processo: expect.stringMatching(/^\d{20}$/),
          orgao: expect.any(String),
          dataDisponibilizacao: expect.any(String),
          conteudo: expect.any(String)
        })
      ])
    )
  }, 30000)

  it("extrai registros de PDF SERDIJUL misto com listas PJe NPU", async () => {
      const rawText =
        extractTextWithProjectReader("SERDIJUL TST 07082026.pdf", "PDF");

      const metadata =
        extractPdfDiaryMetadata(rawText);

      const records =
        parsePdfDiaryRecords(
          normalizePdfDiaryText(rawText),
          metadata
        );

      /*
      * Arquivo real:
      * 7 blocos Publicacao Processo
      * + 8 blocos NPU.
      */
      expect(records)
        .toHaveLength(15);

      const pjeRecord =
        records.find(
          record =>
            record.processo ===
            "1007562-86.2025.4.01.3400"
        );

      expect(pjeRecord)
        .toBeDefined();

      expect(pjeRecord)
        .toMatchObject({
          layout: "SERDIJUL",

          processo:
            "1007562-86.2025.4.01.3400",

          orgao:
            "25 Vara Federal de Juizado Especial Civel da SJDF",

          dataDisponibilizacao:
            "06/08/2026"
        });

      expect(pjeRecord?.advogados).toContain(
        "FABIO CORREA RIBEIRO"
      );

      expect(pjeRecord?.tribunal).toMatch(
        /TRIBUNAL REGIONAL FEDERAL DA 1/i
      );

      const trf2Record =
        records.find(
          record =>
            record.processo ===
            "5006818-28.2025.4.02.5006"
        );

      expect(trf2Record)
        .toBeDefined();

      expect(trf2Record?.tribunal).toMatch(
        /TRIBUNAL REGIONAL FEDERAL DA 2/i
      );
    },
    30000
  );

  it("extrai pauta de julgamento SERDIJUL TRT20", async () => {
    const rawText =
      extractTextWithProjectReader("SERDIJUL TRT20 10082026.pdf", "PDF")

    const metadata =
      extractPdfDiaryMetadata(rawText)

    const records =
      parsePdfDiaryRecords(
        normalizePdfDiaryText(rawText),
        metadata
      )

    expect(records)
      .toHaveLength(3)

    expect(
      records.map(
        item =>
          item.processo
      )
    ).toEqual([
      "0000258-83.2026.5.20.0012",
      "0000714-82.2025.5.20.0007",
      "0001349-63.2025.5.20.0007"
    ])

    expect(
      records.every(
        item =>
          item.advogados.includes("FABIO CORREA RIBEIRO")
      )
    ).toBe(true)
  }, 30000)

  it("extrai registros de SERDIJUL armazenado em DOCX", async () => {
    const rawText = extractTextWithProjectReader("SERDIJUL TJSE 13082026.docx", "DOCX");

    const metadata = extractPdfDiaryMetadata(rawText);

    const records = parsePdfDiaryRecords(normalizePdfDiaryText(rawText), metadata);

    const record = records.find(
      item =>
        item.processoCnj ===
        "0013344-38.2024.8.25.0001"
    );

    const firstRecord = records.find(record => record.processo === "5006405-28.2026.8.25.0084");

    expect(record).toBeDefined();

    expect(record?.processo).toBe("202410201440");

    expect(record?.processoCnj).toBe("0013344-38.2024.8.25.0001");

    expect(record?.processo).not.toBe(record?.processoCnj);

    expect(records.length).toBeGreaterThan(0);

    expect(firstRecord).toBeDefined();

    expect(firstRecord).toMatchObject({
      layout: "SERDIJUL",
      processo: "5006405-28.2026.8.25.0084",
      dataDisponibilizacao: "12/08/2026",
      tipoComunicacao: "Intimacao"
    });

    expect(firstRecord?.partes).toContain("MARIA ROSINEIDE EDUARDO DOS SANTOS");

    expect(firstRecord?.advogados).toEqual(
      expect.arrayContaining([
        expect.stringContaining("FABIO CORREA RIBEIRO")
      ])
    );
  }, 30000);

  it("importa 38 publicacoes do CSV com cabecalho deslocado e totalizador", () => {
    const filePath = docPath("publicacoes_exportadas-50-8776881-20261202_080758.csv")
    const records = readRecorteCsvFile(filePath);

    expect(records).toHaveLength(38);
    expect(new Set(records.map(record => record.case_number)).size).toBe(37);
    expect(records.every(record => record.validateMode === "RECORTE")).toBe(true);
    expect(records.every(record => record.publication_date.format("DD/MM/YYYY") === "02/12/2026")).toBe(true);
    expect(records.every(record => record.availability_date?.format("DD/MM/YYYY") === "01/12/2026")).toBe(true);
  });
})
