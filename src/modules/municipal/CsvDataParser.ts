/**
 * Robust RFC 4180 compliant CSV Parser & Data Ingestion Validator
 * Designed for Dewas Municipal Waste Intelligence Data Ingestion.
 */

import {
  MunicipalDataCategory,
  IngestionPreview,
  ValidationIssue,
} from '../../core/types/municipal';
import { CATEGORY_SCHEMAS } from './municipalSchemas';

/**
 * Auto-detects delimiter: comma, semicolon, or tab
 */
export function detectDelimiter(firstLine: string): string {
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;

  if (tabCount > commaCount && tabCount > semicolonCount) return '\t';
  if (semicolonCount > commaCount && semicolonCount > tabCount) return ';';
  return ',';
}

/**
 * Parses raw CSV line into array of string values handling quotes and escaped quotes.
 */
export function parseCsvLine(line: string, delimiter: string = ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  let i = 0;

  while (i < line.length) {
    const char = line[i];

    if (inQuotes) {
      if (char === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          // Escaped double quote
          current += '"';
          i += 2;
          continue;
        } else {
          // Closing quote
          inQuotes = false;
          i++;
          continue;
        }
      } else {
        current += char;
        i++;
        continue;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
        i++;
        continue;
      } else if (char === delimiter) {
        result.push(current.trim());
        current = '';
        i++;
        continue;
      } else {
        current += char;
        i++;
        continue;
      }
    }
  }

  result.push(current.trim());
  return result;
}

/**
 * Normalizes header string to snake_case identifier for schema comparison.
 * e.g., "Ward Number" -> "ward_number", "Ward No." -> "ward_number", "Total Population" -> "total_population"
 */
export function normalizeHeader(header: string): string {
  const clean = header.trim().toLowerCase().replace(/[^a-z0-9_ ]/g, '');
  const snake = clean.replace(/\s+/g, '_');

  // Common aliases mapping
  const aliases: Record<string, string> = {
    ward_no: 'ward_number',
    wardid: 'ward_number',
    ward_id: 'ward_number',
    ward: 'ward_number',
    zone_no: 'zone_number',
    zone: 'zone_number',
    population: 'total_population',
    households: 'total_households',
    wet_waste: 'wet_waste_tpd',
    dry_waste: 'dry_waste_tpd',
    total_waste: 'total_generation_tpd',
    total_tpd: 'total_generation_tpd',
    coverage_pct: 'coverage_percentage',
    coverage: 'coverage_percentage',
  };

  return aliases[snake] || snake;
}

/**
 * Checks if a cell value represents an empty / missing value.
 */
export function isMissingValue(val: any): boolean {
  if (val === null || val === undefined) return true;
  const str = String(val).trim().toLowerCase();
  return str === '' || str === 'na' || str === 'n/a' || str === '-' || str === 'null' || str === 'nil';
}

/**
 * Parses and validates an uploaded CSV text against category schema specifications.
 */
export function parseAndValidateCsv(
  csvText: string,
  category: MunicipalDataCategory,
  fileName: string = 'uploaded_dataset.csv',
  fileSize: number = csvText.length
): IngestionPreview {
  const issues: ValidationIssue[] = [];
  let fatalErrorsCount = 0;
  let warningsCount = 0;

  const schema = CATEGORY_SCHEMAS[category];
  if (!schema) {
    return {
      fileName,
      fileSize,
      detectedDelimiter: ',',
      headers: [],
      totalRows: 0,
      validRowsCount: 0,
      previewRows: [],
      allParsedRows: [],
      missingValuesCount: 0,
      duplicateRecordsCount: 0,
      duplicateRowIndexes: [],
      issues: [{ row: 1, message: `Unknown data category: ${category}`, severity: 'fatal' }],
      fatalErrorsCount: 1,
      warningsCount: 0,
      canImport: false,
    };
  }

  // Handle line breaks
  const rawLines = csvText.split(/\r\n|\n|\r/).filter((l) => l.trim().length > 0);
  if (rawLines.length === 0) {
    return {
      fileName,
      fileSize,
      detectedDelimiter: ',',
      headers: [],
      totalRows: 0,
      validRowsCount: 0,
      previewRows: [],
      allParsedRows: [],
      missingValuesCount: 0,
      duplicateRecordsCount: 0,
      duplicateRowIndexes: [],
      issues: [{ row: 1, message: 'Uploaded file is completely empty.', severity: 'fatal' }],
      fatalErrorsCount: 1,
      warningsCount: 0,
      canImport: false,
    };
  }

  const delimiter = detectDelimiter(rawLines[0]);
  const rawHeaders = parseCsvLine(rawLines[0], delimiter);
  const normalizedHeaders = rawHeaders.map(normalizeHeader);

  // Validate required columns
  const missingRequired = schema.requiredColumns.filter(
    (reqCol) => !normalizedHeaders.includes(reqCol)
  );

  if (missingRequired.length > 0) {
    fatalErrorsCount++;
    issues.push({
      row: 1,
      message: `Missing required column(s) for ${schema.category}: ${missingRequired.join(', ')}. Found: [${normalizedHeaders.join(', ')}]`,
      severity: 'fatal',
    });
  }

  const allParsedRows: Record<string, any>[] = [];
  const seenPrimaryKeys = new Set<string>();
  const seenRowHashes = new Set<string>();
  const duplicateRowIndexes: number[] = [];
  let missingValuesCount = 0;
  let duplicateRecordsCount = 0;

  const dataLines = rawLines.slice(1);

  for (let idx = 0; idx < dataLines.length; idx++) {
    const rowNum = idx + 2; // Row 1 is header, so data row is idx + 2
    const line = dataLines[idx];
    const cells = parseCsvLine(line, delimiter);

    // Skip empty lines
    if (cells.length === 0 || (cells.length === 1 && cells[0] === '')) {
      continue;
    }

    const rowObj: Record<string, any> = {};
    let rowHasFatal = false;

    // Map cells to normalized headers
    for (let c = 0; c < normalizedHeaders.length; c++) {
      const header = normalizedHeaders[c];
      const rawVal = c < cells.length ? cells[c] : '';
      const isRequired = schema.requiredColumns.includes(header);
      const expectedType = schema.columnTypes[header] || 'string';

      if (isMissingValue(rawVal)) {
        missingValuesCount++;
        rowObj[header] = null;

        if (isRequired) {
          warningsCount++;
          issues.push({
            row: rowNum,
            column: header,
            field: header,
            message: `Required field "${header}" is empty or missing.`,
            severity: 'warning',
          });
        }
        continue;
      }

      // Type parsing and validation
      if (expectedType === 'number') {
        const num = Number(rawVal.replace(/[^0-9.-]/g, ''));
        if (isNaN(num)) {
          fatalErrorsCount++;
          rowHasFatal = true;
          issues.push({
            row: rowNum,
            column: header,
            field: header,
            value: rawVal,
            message: `Field "${header}" expected numeric value, found "${rawVal}".`,
            severity: 'fatal',
          });
          rowObj[header] = rawVal;
        } else {
          rowObj[header] = num;
        }
      } else if (expectedType === 'percentage') {
        const num = Number(rawVal.replace(/[^0-9.-]/g, ''));
        if (isNaN(num) || num < 0 || num > 100) {
          warningsCount++;
          issues.push({
            row: rowNum,
            column: header,
            field: header,
            value: rawVal,
            message: `Percentage field "${header}" value ${rawVal}% is outside standard range (0-100%).`,
            severity: 'warning',
          });
          rowObj[header] = isNaN(num) ? rawVal : num;
        } else {
          rowObj[header] = num;
        }
      } else if (expectedType === 'date') {
        const parsedTimestamp = Date.parse(rawVal);
        if (isNaN(parsedTimestamp)) {
          warningsCount++;
          issues.push({
            row: rowNum,
            column: header,
            field: header,
            value: rawVal,
            message: `Field "${header}" expected date format (YYYY-MM-DD), found "${rawVal}".`,
            severity: 'warning',
          });
          rowObj[header] = rawVal;
        } else {
          // Normalize to YYYY-MM-DD if possible
          try {
            rowObj[header] = new Date(parsedTimestamp).toISOString().split('T')[0];
          } catch {
            rowObj[header] = rawVal;
          }
        }
      } else {
        // Plain string
        rowObj[header] = rawVal;
      }
    }

    // Duplicate check on primary key
    const pkCol = schema.primaryKeyColumn;
    const pkVal = rowObj[pkCol];
    if (pkVal !== undefined && pkVal !== null && pkVal !== '') {
      const pkString = String(pkVal).trim().toLowerCase();
      if (seenPrimaryKeys.has(pkString)) {
        duplicateRecordsCount++;
        duplicateRowIndexes.push(rowNum);
        warningsCount++;
        issues.push({
          row: rowNum,
          column: pkCol,
          field: pkCol,
          value: pkVal,
          message: `Duplicate primary key value "${pkVal}" detected on column "${pkCol}".`,
          severity: 'warning',
        });
      } else {
        seenPrimaryKeys.add(pkString);
      }
    }

    // Exact duplicate row check
    const rowHash = JSON.stringify(rowObj);
    if (seenRowHashes.has(rowHash)) {
      if (!duplicateRowIndexes.includes(rowNum)) {
        duplicateRecordsCount++;
        duplicateRowIndexes.push(rowNum);
        warningsCount++;
        issues.push({
          row: rowNum,
          message: `Exact identical duplicate record detected at row ${rowNum}.`,
          severity: 'warning',
        });
      }
    } else {
      seenRowHashes.add(rowHash);
    }

    if (!rowHasFatal) {
      allParsedRows.push(rowObj);
    }
  }

  const totalRows = dataLines.length;
  const validRowsCount = allParsedRows.length;
  const canImport = fatalErrorsCount === 0 && totalRows > 0;

  return {
    fileName,
    fileSize,
    detectedDelimiter: delimiter,
    headers: normalizedHeaders,
    totalRows,
    validRowsCount,
    previewRows: allParsedRows.slice(0, 10),
    allParsedRows,
    missingValuesCount,
    duplicateRecordsCount,
    duplicateRowIndexes,
    issues,
    fatalErrorsCount,
    warningsCount,
    canImport,
  };
}

/**
 * Generates downloadable CSV content string from an array of records.
 */
export function generateCsvString(records: Record<string, any>[], columns?: string[]): string {
  if (!records || records.length === 0) return '';

  const cols = columns && columns.length > 0 ? columns : Object.keys(records[0]);
  const headerLine = cols.join(',');

  const lines = records.map((row) => {
    return cols
      .map((col) => {
        const val = row[col];
        if (val === null || val === undefined) return '';
        const str = String(val);
        if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      })
      .join(',');
  });

  return [headerLine, ...lines].join('\n');
}

/**
 * Generates sample CSV template string for a specific category.
 */
export function generateCategoryTemplateCsv(category: MunicipalDataCategory): string {
  const schema = CATEGORY_SCHEMAS[category];
  if (!schema) return '';
  return generateCsvString(schema.sampleTemplateRows);
}
