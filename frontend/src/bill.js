const fields = [
  ["balance", "Balance shown on this statement", /current amount due|current balance due|total amount due|total balance due|patient balance due|balance due from patient|amount due from patient|amount due now|amount to pay|amount you owe|please pay this amount|pay this amount|statement balance|patient balance|balance due|amount due|total due|please pay/],
  ["charges", "Billed charges", /total billed charges|total charges|total billed|billed charges|amount billed|original charges/],
  ["adjustments", "Adjustments", /total adjustments|contractual adjustments?|insurance adjustments?|insurance discounts?|adjustments?/],
  ["insurance", "Insurance payments", /insurance payments?|insurance paid|plan paid|total insurance payments|paid by insurance/],
  ["patient", "Patient payments", /patient payments?|total patient payments|payments from patient/],
];

const money = /^(?<negative>[-−])?\s*\$?\s*(?<dollars>\d{1,3}(?:,\d{3})+|\d+)(?:\.(?<cents>\d{2}))?$/;

function parseCents(text) {
  const parentheses = text.startsWith("(") && text.endsWith(")");
  const credit = text.match(/\s*CR$/i);
  const amount = parentheses ? text.slice(1, -1).trim() : credit ? text.slice(0, credit.index).trim() : text;
  const match = money.exec(amount);
  if (!match || ((parentheses || credit) && match.groups.negative)) return null;
  if (!match.groups.cents && !amount.includes("$")) return null;
  const value = Number(match.groups.dollars.replaceAll(",", "")) * 100 + Number(match.groups.cents || 0);
  if (!Number.isSafeInteger(value)) return null;
  return parentheses || credit || match.groups.negative ? -value : value;
}

const dueDateSuffix = /\s+(?:due date\s*:?\s*|due\s+(?:on\s+)?|due\s+by\s+|by\s+)\d{1,4}[/-]\d{1,2}[/-]\d{2,4}$/i;
const labelSeparator = /\s*(?::|\.{2,}|\s[-–—]\s)\s*/;

function findFieldEvidence(page, labels, id) {
  const evidence = [];
  const prefix = new RegExp(`^(?:${labels.source})(?=\\s|:|\\$|\\(|\\.|$)`, "i");
  for (const [index, raw] of page.lines.entries()) {
    // A tab or a wide PDF gap can separate side-by-side summary cells.
    const cells = raw.trim().split(/\t+| {3,}/);
    for (const [cellIndex, cell] of cells.entries()) {
      const match = prefix.exec(cell);
      if (!match) continue;
      const remainder = cell.slice(match[0].length);
      const separator = labelSeparator.exec(remainder);
      const explicitSeparator = separator?.index === 0;
      let candidate = (explicitSeparator ? remainder.slice(separator[0].length) : remainder).trim();
      let sourceText = raw.trim();
      if (!candidate && cellIndex + 1 < cells.length) candidate = cells[cellIndex + 1].trim();
      if (!candidate && cells.length === 1 && page.lines[index + 1]) {
        const next = page.lines[index + 1].trim();
        // A bare number could be a page number, ID, or a neighboring column.
        if (next.includes("$") && parseCents(next) !== null) {
          candidate = next;
          sourceText += "\n" + next;
        }
      }
      if (id === "balance") candidate = candidate.replace(dueDateSuffix, "");
      // Ignore prose or a more specific label that merely starts with these words.
      if (candidate && !explicitSeparator && !/^[\d$(−-]/.test(candidate)) continue;
      evidence.push({ page: page.number, line: index + 1, text: sourceText, cents: parseCents(candidate) });
    }
  }
  return evidence;
}

export function analyzeStatement(pages) {
  const isEob = pages.some(page => page.lines.some(line => /^(?:explanation of benefits\b|this is not a bill\b)/i.test(line.trim())));
  const readableCount = pages.filter(page => page.lines.some(line => /[a-z]{2}/i.test(line))).length;
  const partial = readableCount > 0 && readableCount < pages.length;
  const amounts = fields.map(([id, label, labels]) => {
    const evidence = pages.flatMap(page => findFieldEvidence(page, labels, id));
    const values = new Set(evidence.map(item => item.cents));
    const balanceNeedsReview = id === "balance" && (isEob || partial);
    const found = evidence.length > 0 && values.size === 1 && !values.has(null) && !balanceNeedsReview;
    return {
      id,
      label,
      status: found ? "found" : evidence.length || balanceNeedsReview ? "review" : "missing",
      cents: found ? evidence[0].cents : null,
      evidence,
    };
  });
  return { readable: readableCount > 0, isEob, partial, amounts, pages };
}
